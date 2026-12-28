// Links that the frontend shows as clickable links have to be http(s) links,
// so nobody can store a javascript: or data: link. The URL parser reads the
// link the same way browsers do, including tabs or newlines inside the scheme.
function isWebLink(value) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return;
  }

  let url = null;
  try {
    url = typeof value === "string" && new URL(value);
  } catch {
    // Not a URL, handled below.
  }

  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw new Error("The link should be a valid URL starting with http:// or https://.");
  }
}

// The setter of a link field: the link is stored without the spaces around it, and a blank one
// as null. Anything that is not a text stays as sent, for isWebLink to refuse. So does the stored
// value: the forms send it back, and an old one that is no link must not count as changed.
function linkSetter(field) {
  return function setLink(value) {
    const isNewText = typeof value === "string" && value !== this.getDataValue(field);
    this.setDataValue(field, isNewText ? value.trim() || null : value);
  };
}

module.exports = { isWebLink, linkSetter };
