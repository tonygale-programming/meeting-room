/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of a real bookings API, e.g. `https://api.example.com`. Empty means same origin. */
  readonly VITE_API_BASE_URL?: string
  /** `disabled` turns the MSW mock API off; anything else (or unset) keeps it on. */
  readonly VITE_API_MOCKING?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
