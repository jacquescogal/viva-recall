// Reading a user's own file into text for writing cards (R-043). The main-process entry point is `readSource`.
export { readSource, type ReadSourceOptions } from './readSource'
export { MAX_SOURCE_BYTES, MAX_SOURCE_CHARACTERS, sourceTimeoutMs } from './limits'
export { SOURCE_EXTENSIONS } from './registry'
export { SourceError, type SourceErrorCode, type SourceKind, type SourceSection, type SourceText } from './types'
