const path = require('path');
const util = require('util');
const fs = require('fs');
const { randomUUID } = require('crypto');
const sharp = require('sharp');
const multer = require('multer');
const { fileTypeFromFile } = require('file-type');

const errors = require('./errors');
const log = require('./logger');
const config = require('../config');
const { canViewImage } = require('./member-picture');

const uploadFolderName = `${config.media_dir}/headimages`;
const allowedExtensions = ['.png', '.jpg', '.jpeg'];

const storage = multer.diskStorage({
    // multers disk storage settings
    destination(req, file, cb) {
        cb(null, uploadFolderName);
    },

    filename(req, file, cb) {
        cb(null, randomUUID() + path.extname(file.originalname));
    },
});
// Profile and event pictures; a photo from a phone fits well within this.
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const upload = multer({
    storage,
    limits: { fileSize: MAX_IMAGE_SIZE, files: 1, fields: 10 },
    fileFilter(req, file, cb) {
        const extension = path.extname(file.originalname).toLowerCase();
        if (!allowedExtensions.includes(extension)) {
            const allowed = allowedExtensions.map((e) => `'${e}'`).join(', ');
            const err = new Error(`Allowed extensions: ${allowed}.`);
            err.code = 'WRONG_EXTENSION';
            return cb(err);
        }

        return cb(null, true);
    },
}).single('head_image');

const uploadAsync = util.promisify(upload);

// Removes a file from disk. A file that's already gone (or can't be removed) is
// only logged: by then the user points to the new image, so the request succeeded.
const removeFile = async (filePath) => {
    try {
        await fs.promises.unlink(filePath);
    } catch (error) {
        log.warn({ err: error, filePath }, 'Could not remove image file');
    }
};

exports.removePicture = async (name) => {
    const original = path.join(uploadFolderName, name);
    await Promise.all([removeFile(original), removeFile(original + '.webp')]);
};

// Retain the original for future conversions. Sharp strips metadata by default.
const makePreview = async (original) => {
    const bytes = await sharp(original, { limitInputPixels: 64_000_000 })
        .autoOrient()
        .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    // Concurrent first reads of an older upload must never see a partial file.
    const temporary = original + '.' + randomUUID();
    try {
        await fs.promises.writeFile(temporary, bytes);
        await fs.promises.rename(temporary, original + '.webp');
    } catch (error) {
        await removeFile(temporary);
        throw error;
    }
    return bytes;
};

exports.getImage = async (req, res) => {
    if (!canViewImage(req, req.currentUser)) {
        return errors.makeForbiddenError(res, 'You cannot view this picture.');
    }
    const { image } = req.currentUser;
    if (!image) {
        return errors.makeNotFoundError(res, 'No picture available.');
    }

    const original = path.join(uploadFolderName, image);
    let bytes;
    try {
        bytes = await fs.promises.readFile(original + '.webp');
    } catch {
        // Older uploads only have the original. Never send that file as a fallback.
        try {
            bytes = await makePreview(original);
        } catch (conversionError) {
            log.warn({ err: conversionError }, 'Could not load member picture');
            return errors.makeNotFoundError(res, 'No picture available.');
        }
    }

    // Recheck permissions before Express can answer a conditional request with 304.
    return res.set('Cache-Control', 'private, no-cache').type('image/webp').send(bytes);
};

// Same rule as for editing the profile: yourself, or with the update:member permission.
const canChangeImage = (req) =>
    req.user.id === req.currentUser.id || req.permissions.hasPermission('update:member');

exports.uploadImage = async (req, res) => {
    if (!canChangeImage(req)) {
        return errors.makeForbiddenError(
            res,
            'Permission update:member is required, but not present.',
        );
    }

    const oldimg = req.currentUser.image;

    try {
        await fs.promises.mkdir(uploadFolderName, { recursive: true });
        await uploadAsync(req, res);
    } catch (error) {
        log.error({ err: error }, 'Could not store image');

        if (error.code === 'LIMIT_FILE_SIZE') {
            return errors.makeValidationError(res, 'The image should be at most 5 MB.');
        }

        if (error.message === 'Unexpected end of form') {
            return errors.makeValidationError(res, 'No head_image is specified.');
        }

        // A wrong extension and multer's other refusals are about the request.
        if (error.code === 'WRONG_EXTENSION' || error.name === 'MulterError') {
            return errors.makeValidationError(res, error.message);
        }

        // Anything else failed on the server's disk, and its text can name paths on it.
        return errors.makeInternalError(res);
    }

    // If the head_image field is missing, do nothing.
    if (!req.file) {
        return errors.makeValidationError(res, 'No head_image is specified.');
    }

    // If the file's content is malformed, don't save it.
    const type = await fileTypeFromFile(req.file.path);

    // file-type reports every JPEG as 'jpg', so compare '.jpeg' uploads as '.jpg'.
    const originalExtension = path
        .extname(req.file.originalname)
        .toLowerCase()
        .replace(/^\.jpeg$/, '.jpg');
    const determinedExtension = type && type.ext ? `.${type.ext}` : 'unknown';

    if (
        originalExtension !== determinedExtension ||
        !allowedExtensions.includes(determinedExtension)
    ) {
        await removeFile(req.file.path);
        return errors.makeValidationError(res, 'Malformed file content.');
    }

    try {
        await makePreview(req.file.path);
    } catch (error) {
        await removeFile(req.file.path);
        log.warn({ err: error }, 'Could not convert uploaded picture');
        if (error.code) {
            return errors.makeInternalError(res);
        }
        return errors.makeValidationError(
            res,
            'Cannot process this picture. Use a valid PNG or JPEG up to 64 megapixels.',
        );
    }

    try {
        await req.currentUser.update({ image: req.file.filename });
    } catch (error) {
        await exports.removePicture(req.file.filename);
        throw error;
    }

    // Remove old file
    if (oldimg) {
        await exports.removePicture(oldimg);
    }

    return res.json({
        success: true,
        message: 'File uploaded successfully',
        data: canViewImage(req, req.currentUser) ? req.currentUser.image : null,
    });
};

exports.removeImage = async (req, res) => {
    if (!canChangeImage(req)) {
        return errors.makeForbiddenError(
            res,
            'Permission update:member is required, but not present.',
        );
    }

    if (!req.currentUser.image) {
        return errors.makeValidationError(res, 'No image is specified for the user.');
    }

    const oldimg = req.currentUser.image;
    await req.currentUser.update({
        image: null,
    });

    await exports.removePicture(oldimg);

    return res.json({
        success: true,
        message: 'File removed successfully',
        data: req.currentUser.image,
    });
};
