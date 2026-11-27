/** Project details shown in the header and footer. Change these in one place. */
export const REPO_URL = 'https://github.com/Ameer-Hassoon/image-format-lab'

export const AUTHOR = {
  en: 'Ameer Safaa Hassoon',
  ar: 'امير صفاء حسون',
}

/** Public files are served under the site's base path (for example on GitHub Pages). */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`

export const SAMPLES = {
  photo: { url: asset('samples/sample-photo.jpg'), name: 'sample-photo.jpg' },
  logo: { url: asset('samples/sample-logo.svg'), name: 'sample-logo.svg' },
}
