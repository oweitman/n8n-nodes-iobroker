# Publishing to npm

The manual [Publish to npm](../.github/workflows/publish.yml) GitHub Action publishes
`n8n-nodes-iobroker` with a provenance statement. It offers two channels:

| Channel  | Version example | npm dist-tag | Default `npm install n8n-nodes-iobroker` |
| -------- | --------------- | ------------ | ---------------------------------------- |
| `stable` | `0.8.0`         | `latest`     | Moves to the new release                 |
| `beta`   | `0.8.0-beta.0`  | `next`       | Stays on the current stable release      |

Users can opt into a beta with an exact version such as
`npm install n8n-nodes-iobroker@0.8.0-beta.0`, or with the moving
`npm install n8n-nodes-iobroker@next` tag. Use the exact version in n8n's
community node installer when testing a specific beta.

## One-time npm setup

In the settings for the existing npm package `n8n-nodes-iobroker`, open
**Publish access > Trusted Publishers** and add a **GitHub Actions** publisher:

- Organization or user: `oweitman`
- Repository: `n8n-nodes-iobroker`
- Workflow filename: `publish.yml`
- Environment: leave empty
- Allowed action: enable direct `npm publish`

The workflow uses GitHub's OIDC token; no `NPM_TOKEN` secret is required. The
workflow must be present on GitHub before its first manual run. Keep the
repository field in `package.json` aligned with this GitHub repository.

## Release steps

1. Choose a **new** version greater than the published `0.7.0`. For example,
   run `npm version 0.8.0-beta.0 --no-git-tag-version` for a beta or
   `npm version 0.8.0 --no-git-tag-version` for stable. For subsequent betas,
   increase the beta number (`0.8.0-beta.1`, and so on). This updates both
   `package.json` and `package-lock.json`.
2. Review and commit the source and version change. Create a tag with a `v`
   prefix on that commit, for example `git tag v0.8.0-beta.0`, and push both
   the commit and tag wit `git push origin v0.8.0-beta.0`. The action refuses to
   publish unless the selected commit exactly matches the matching tag.
3. In GitHub **Actions > Publish to npm > Run workflow**, select the release
   commit's branch and choose `stable` or `beta`. The job runs tests, lint,
   the n8n scanner, and `npm publish --provenance` with the corresponding tag.
4. Check the published version and npm tags with
   `npm view n8n-nodes-iobroker dist-tags --json`. For a beta, confirm that
   `latest` still points to the previous stable release and `next` points to
   the beta. Inspect the new npm package page for the provenance statement and
   verify that its repository and commit match the release tag.

The action does not start on tag pushes; selecting a channel and running it is
always an explicit step. npm does not permit republishing the same version.
