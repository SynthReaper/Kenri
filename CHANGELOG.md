# Changelog

Significant user-facing changes belong here. Release entries should use the release tag and date. Keep unreleased work under **Unreleased** until it is tagged.

## Unreleased

### Added

- A UK free TV Licence preview backed by official age and Pension Credit guidance, with a draft rulepack and a direct link to the issuing authority.
- A searchable public benefits directory with program pages, dated official updates, and source-backed Help to Save and Canadian Dental Care Plan checks.
- Verification for the shipped JSON rulepack and WebAssembly engine, rulepack mutation tests and relative Markdown paths.
- An illustrated README, contributor and security guides, and operating references for maintaining and reviewing the project.

### Changed

- Redesigned the homepage, directory, program pages and eligibility checker. Directory filters can be shared by URL, and the checker offers explicit unsure responses, answer progress and a retry state.

- The form begins blank, evaluates answers in the browser, explains missing information and clears answers on request. The checker disables evaluation after the pack's review date.
- The static build generates its required files from the repository and uses the runtime from the same Go toolchain.
- WOCS scoring checks use the organizer's exact PR labels and Kenri's issue assignment policy.

### Removed

- The demo's assumed application deadline and profile save that stored answers in local site data.
- The cache-first service worker. The migration worker clears the old cache when an existing installation updates.

### Upgrade note

Keep `/sw.js` available when upgrading a deployment from the original preview. See the [deployment guide](apps/docs/README.md#update-and-roll-back) for migration and rollback.
