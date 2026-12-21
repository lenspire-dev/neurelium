import { defineEnvVars } from '@sveltejs/kit/env';

function requireNonEmpty(name: string, value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(`${name} must be a non-empty string.`);
  }
  return trimmed;
}

function validateEndpoint(value: string | undefined): string {
  const endpoint = requireNonEmpty('PUBLIC_APPWRITE_ENDPOINT', value);

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('PUBLIC_APPWRITE_ENDPOINT must be a valid absolute URL.');
  }

  const isLocalHttp =
    url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');

  if (url.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('PUBLIC_APPWRITE_ENDPOINT must use https: (or http://localhost / 127.0.0.1).');
  }

  return endpoint;
}

export const variables = defineEnvVars({
  PUBLIC_APPWRITE_ENDPOINT: { public: true, schema: validateEndpoint },
  PUBLIC_APPWRITE_PROJECT_ID: {
    public: true,
    schema: (value) => requireNonEmpty('PUBLIC_APPWRITE_PROJECT_ID', value)
  },
  PUBLIC_APPWRITE_DATABASE_ID: {
    public: true,
    schema: (value) => requireNonEmpty('PUBLIC_APPWRITE_DATABASE_ID', value)
  }
});
