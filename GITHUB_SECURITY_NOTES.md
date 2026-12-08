# GitHub safety cleanup

This archive has been prepared for public repository use.

## Removed
- Google AI Studio workspace metadata and temporary artifact files (`.aistudio/`)
- AI Studio-uploaded asset directory (`public/assets/aistudio/`)
- AI Studio-specific project metadata and generated README instructions

## Sanitized
- Removed embedded TMDB and OMDb API key fallbacks from source.
- Removed AI Studio-specific User-Agent strings and preview comments.
- Replaced environment example with blank placeholders.
- Expanded `.gitignore` to exclude local environment files and AI Studio workspace data.

## Before publishing
1. Review the complete diff and run the app/build locally.
2. Add real credentials only to local `.env` or your hosting provider's secret manager.
3. If any removed key was previously published, revoke/rotate it at its provider.
4. Check Git history too: deleting a key from the latest files does not erase it from previous commits.

The app's optional, user-configured Gemini feature remains; no Gemini API key is embedded in this archive. This is a static cleanup, not a guarantee that the project contains no vulnerabilities or third-party secrets.
