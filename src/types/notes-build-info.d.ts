/** Build provenance of the notes app, from `notesBuildInfoPlugin`. */
declare module 'virtual:notes-build-info' {
  const info: {
    version: string;
    sourceVersion: string;
    tag: string | null;
    commit: string | null;
    dirty: boolean | null;
    builtAt: string;
    channel: 'release' | 'development';
  };
  export default info;
}
