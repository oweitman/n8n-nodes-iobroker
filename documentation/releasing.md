# Publishing to npm

The manual [Publish to npm](../.github/workflows/publish.yml) GitHub Action publishes
`n8n-nodes-iobroker` with npm provenance. Choose one channel when starting the action:

| Channel  | Version format             | npm tag  | Effect on default installation     |
| -------- | -------------------------- | -------- | ---------------------------------- |
| `stable` | `MAJOR.MINOR.PATCH`        | `latest` | Installs the new version           |
| `beta`   | `MAJOR.MINOR.PATCH-beta.N` | `next`   | Keeps the current `latest` version |

To install a specific beta, enter `n8n-nodes-iobroker@RELEASE_VERSION` in n8n's community
node installer, replacing `RELEASE_VERSION` with the complete beta version. The moving
`n8n-nodes-iobroker@next` tag is another explicit opt-in.

## One-time npm setup

In the settings for the existing npm package `n8n-nodes-iobroker`, open
**Publish access > Trusted Publishers** and add a **GitHub Actions** publisher:

- Organization or user: `oweitman`
- Repository: `n8n-nodes-iobroker`
- Workflow filename: `publish.yml`
- Environment: leave empty
- Allowed action: enable direct `npm publish`

The workflow uses GitHub's OIDC token; no `NPM_TOKEN` secret is required.

## New release: PowerShell commands

Run these commands from the repository root. Replace the single placeholder below with the
**complete new version**. Choose a stable version for the `stable` channel or a version ending
in `-beta.N` for the `beta` channel. The version must not already exist on npm or as a Git tag.

```powershell
$releaseVersion = 'RELEASE_VERSION'
```

1. Commit any pending source or documentation changes first. Start the release from a clean,
   up-to-date `main` branch. `git status --short` must have no output after the pull. If the
   pull cannot fast-forward, resolve that branch divergence before continuing.

   ```powershell
   git switch main
   git fetch origin
   git pull --ff-only origin main
   git status --short
   ```

2. Check that the release tag does not already exist locally or on GitHub. Both commands must
   produce no output. If a tag exists, stop and use the correction procedure below.

   ```powershell
   git tag --list "v$releaseVersion"
   git ls-remote --tags origin "refs/tags/v$releaseVersion"
   ```

3. Set the version in **both** `package.json` and `package-lock.json`. The
   `--allow-same-version` flag also repairs the lockfile if `package.json` already has the
   selected version. Verify all three version fields before committing.

   ```powershell
   npm version $releaseVersion --no-git-tag-version --allow-same-version
   node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)throw new Error('Version mismatch');console.log(p.version)"
   git diff -- package.json package-lock.json
   ```

4. Run the release checks. Fix failures before continuing.

   ```powershell
   npm test
   npm run lint
   npm run scan:verification
   git diff --check
   ```

5. Commit the version change, then create the tag **on that commit**. Check that the tag and
   `HEAD` resolve to the same commit before pushing. If other reviewed files belong in the
   release, stage them explicitly before the commit.

   ```powershell
   git add package.json package-lock.json
   git commit -m "Release v$releaseVersion"
   git tag "v$releaseVersion"
   $releaseCommit = (git rev-parse HEAD).Trim()
   $tagCommit = (git rev-list -n 1 "v$releaseVersion").Trim()
   if ($releaseCommit -ne $tagCommit) { throw 'Release tag points to another commit' }
   git status --short
   git push origin main
   git push origin "v$releaseVersion"
   ```

6. On GitHub, open **Actions > Publish to npm > Run workflow**. Select branch **main** and
   choose the channel matching the version format. The workflow checks the package and lockfile
   versions, requires tag `v$releaseVersion` to point to the selected commit, then runs tests,
   lint, the n8n scanner, and `npm publish --provenance`.

7. Check the result. For `stable`, `latest` must point to the new version; for `beta`, `next`
   must point to it and `latest` must stay on the previous stable release. The published
   `gitHead` must equal `$releaseCommit`, and npm must show a provenance attestation.

   ```powershell
   npm view n8n-nodes-iobroker dist-tags --json
   npm view "n8n-nodes-iobroker@$releaseVersion" version gitHead dist.attestations --json
   ```

The workflow starts only when you select **Run workflow**. Pushing a tag does not publish.
Published npm versions cannot be reused.

## Correct a failed release before publishing

The failed run linked on 2026-12-07 stopped before `npm publish`: `package.json` contained the
stable version, while both version fields in `package-lock.json` still contained the beta
version. The matching tag had also been created before the version commit, so it points to an
older commit. The lockfile in this checkout has already been synchronized.

To retry **the same unpublished version**, set `$releaseVersion` to that version and run the
checks in steps 3 and 4 above. Commit the corrected lockfile and any reviewed release
documentation, then push `main`. Only after that, replace the incorrect tag on GitHub and
verify the new tag target:

```powershell
$releaseVersion = 'RELEASE_VERSION'
git add package.json package-lock.json .github/workflows/publish.yml documentation/releasing.md documentation/n8n-verification-plan.md
git commit -m "Correct release v$releaseVersion"
git push origin main
git tag -d "v$releaseVersion"
git push origin --delete "v$releaseVersion"
git tag "v$releaseVersion"
$releaseCommit = (git rev-parse HEAD).Trim()
$tagCommit = (git rev-list -n 1 "v$releaseVersion").Trim()
if ($releaseCommit -ne $tagCommit) { throw 'Release tag points to another commit' }
git push origin "v$releaseVersion"
```

Then rerun the GitHub workflow on **main** with the matching channel. Do not replace a tag for
a version already published to npm. If the tag cannot be changed, choose a new version and
follow the new-release procedure instead.
