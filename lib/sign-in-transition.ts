import { reportReturnPath } from './routes';

export function signInDestination(value: unknown) {
  return value === '/' || value === '/admin' ? value : typeof value === 'string' ? reportReturnPath(value) ?? '/' : '/';
}

export function signInCompletionPath(destination: unknown) {
  return `/login/complete?next=${encodeURIComponent(signInDestination(destination))}`;
}
