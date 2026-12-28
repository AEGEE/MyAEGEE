# Release bot credentials

semantic-release does not use a personal account. GitHub releases are made, and tags pushed, by the **AEGEE Release Bot** GitHub App:

- App settings (AEGEE organization owners only): <https://github.com/organizations/AEGEE/settings/apps/aegee-release-bot>
- App ID: `5863453`
- Installed on `AEGEE/MyAEGEE` only, with the repository permission Contents (read and write). It needs no webhook.

## Where the credential is

Only in the CircleCI context `myaegee-release-bot` (AEGEE organization settings in CircleCI, **Contexts**: <https://app.circleci.com/settings/organization/github/AEGEE/contexts>). Only the `*-docker-build-and-push` jobs use it, and its expression restriction `pipeline.git.branch == "stable" and not job.ssh.enabled` keeps it away from jobs on other branches and from jobs rerun with SSH.

| Variable                 | Value                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_APP_ID`          | `5863453`                                                                                                                                                                                                           |
| `GITHUB_APP_PRIVATE_KEY` | The App's private key (`.pem`), base64-encoded on one line (`base64 -w0 <file>`), because CircleCI variables cannot hold multiple lines. Pasting the `.pem` itself also works: the script puts its line breaks back |

The Docker Hub login that these jobs push the images with, `DOCKER_LOGIN` and `DOCKER_PASSWORD`, belongs in the same context. If they are still in the CircleCI project settings, [move them](#move-or-replace-the-docker-hub-login).

The private key is deliberately not kept anywhere else, such as a password manager. If it is lost, generate a new one. In each release job, `.circleci/github-app-token.mjs` uses the key to get an installation token that lasts one hour and only works on this repository. No other GitHub credential is needed: remove any `GH_TOKEN`, `GITHUB_TOKEN` or `GIT_CREDENTIALS` variable from the CircleCI project settings, and have its owner revoke the token. Don't put the App variables in the project settings either: every job on every branch can read those.

## No shared cache in the release jobs

Jobs on every branch write to the same CircleCI cache of pnpm packages, so someone who can push a branch could put a changed package in it. The release jobs therefore install with the `install-for-release` command in `.circleci/config.yml`, which downloads everything from the npm registry and doesn't use a cache. Don't add `restore_cache`, `node/install-packages` with a cache, or `attach_workspace` to a job that has this context.

## Move or replace the Docker Hub login

Every job on every branch can read the variables in the CircleCI project settings, so the login belongs in the context. In this order no release is ever without a login. When a variable is in both places, CircleCI uses the one from the context.

1. In the CircleCI configuration on `stable`, check that all `*-docker-build-and-push` jobs have `context: myaegee-release-bot`, also `nginx-static-docker-build-and-push`.
2. On Docker Hub, signed in as the account that pushes the images, create a new personal access token with **Read & Write** permission (**Account settings**, **Personal access tokens**). Don't move the old one: jobs on every branch could read it.
3. In the `myaegee-release-bot` context, add `DOCKER_LOGIN` (the account name) and `DOCKER_PASSWORD` (the new token), or replace their values.
4. In CircleCI, rerun `nginx-static-docker-build-and-push` of the latest pipeline on `stable` that has it (scheduled audit pipelines don't). It only pushes the `nginx-static` image again. Then look at the token on Docker Hub: **Last used** has to show this run. If not, the job still used the old login.
5. Delete `DOCKER_LOGIN` and `DOCKER_PASSWORD` from the project settings (**Project Settings**, **Environment Variables**), if they are there, and rerun the same job once more.
6. Check whether anything else signs in with the old token or password, such as another AEGEE repository, and give it its own token. Then delete the old token on Docker Hub, or change the password if the old value was the account's password.

If step 4 fails, remove both variables from the context: the ones in the project settings apply again. If the login was already only in the context, correct the values there. If step 5 fails, also correct them in the context: never put the new token in the project settings. A failed push replaces no image, so afterwards rerun the release jobs that failed in between.

## Regenerate the key

When it is lost or leaked, or when someone who had it leaves:

1. On the App settings page, under **Private keys**, click **Generate a private key**. The `.pem` file downloads.
2. Encode it on one line: `base64 -w0 aegee-release-bot.*.private-key.pem` (on macOS: `base64 -i <file>`).
3. In the `myaegee-release-bot` context in CircleCI, replace the value of `GITHUB_APP_PRIVATE_KEY` with the output.
4. Back on the App settings page, delete the old key.
5. Delete the downloaded `.pem` file.
6. The next release job on `stable` shows whether it works. To check straight away, rerun the last `*-docker-build-and-push` job on `stable` in CircleCI. semantic-release creates nothing when there is nothing new to release, but the job does build and push that module's Docker image again under the same version.

## Revoke access straight away

For example after a leak: suspend the App's installation. In the AEGEE organization settings, go to **Third-party Access**, **GitHub Apps**, then **Configure** next to AEGEE Release Bot, and click **Suspend**. This blocks the App at once, including tokens it already made. Then regenerate the key as described above (GitHub won't delete an App's only key, so generate the new one first) and unsuspend the installation. Releases fail while the installation is suspended.

## When releases fail at "Run semantic-release"

Look for a line starting with `github-app-token:` in the job log:

- `GITHUB_APP_ID is not set` or `GITHUB_APP_PRIVATE_KEY is not set`: a variable is missing from the context, or the job doesn't have `context: myaegee-release-bot` in `.circleci/config.yml`.
- `GITHUB_APP_PRIVATE_KEY is not a valid private key`: the variable doesn't hold the whole key, for example because it was cut off when pasting, or it was base64-encoded twice. In CircleCI the masked value shows its last four characters: for `base64 -w0` output they are usually `LQo=`.
- `GET /repos/AEGEE/MyAEGEE/installation returned 404: Integration not found`: `GITHUB_APP_ID` is wrong.
- `GET /repos/AEGEE/MyAEGEE/installation returned 404` with another message: the App is not installed on MyAEGEE.
- `... returned 401`: the key is not this App's or was deleted (regenerate it as described above), or `GITHUB_APP_ID` is wrong.
- `POST /app/installations/.../access_tokens returned 403`: the installation is probably suspended.
- `POST /app/installations/.../access_tokens returned 422`: the App is missing the Contents permission.
- `... failed: ...`: GitHub could not be reached. The script tries three times (logging `; retrying`) before it gives up.
