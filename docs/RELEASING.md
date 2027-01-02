# Making a release

Releases are made by hand, so that a person decides when one is ready.

## 1. Raise the version

On a branch, set the new version in three places:

```bash
npm version 0.3.0 --no-git-tag-version
```

Then change `version` in `src-tauri/Cargo.toml` and `crates/engine/Cargo.toml`, and run this so that the lock files follow:

```bash
cargo check --manifest-path src-tauri/Cargo.toml && cargo check --manifest-path crates/engine/Cargo.toml
```

Merge it into `main` and wait for the [Build workflow](https://github.com/Cool-Human/strut/actions/workflows/build.yml) to pass there.

## 2. Download the installers

Open that run of the Build workflow. Under **Artifacts**, download all three and unzip them.

| Artifact | Files for the release |
|---|---|
| strut-Windows | `STRUT_0.3.0_x64-setup.exe` |
| strut-macOS | `STRUT_0.3.0_universal.dmg` |
| strut-Linux | `STRUT_0.3.0_amd64.AppImage`, `STRUT_0.3.0_amd64.deb`, `STRUT-0.3.0-1.x86_64.rpm` |

The Windows artifact also holds an `.msi`, for offices that install software centrally. It can be added too.

## 3. Try them

Open each one you can, on the system it is for. Open an example, and a `.std` file.

## 4. Publish

1. On GitHub, go to **Releases** and choose **Draft a new release**.
2. Create the tag `v0.3.0` on `main`.
3. Attach all five files.
4. In the notes, say what is new, that the installers are not signed, and link to [INSTALLING.md](INSTALLING.md). Keep the line "Educational use only. Do not use it to design or certify anything."
5. Say whether results have been compared with STAAD. Do not say a version's gate in [ROADMAP.md](../ROADMAP.md) is passed unless it is.
6. Tick **Set as a pre-release** if the gate is not passed. Then publish.

## The web version

It is at https://cool-human.github.io/strut/ and follows `main`. The [Web version workflow](https://github.com/Cool-Human/strut/actions/workflows/web.yml) tests, builds and publishes it after every merge, so it can be newer than the last release.

GitHub Pages has to be turned on once: **Settings > Pages > Build and deployment > Source > GitHub Actions**. Until then the workflow fails at its deploy step, and nothing else is affected.
