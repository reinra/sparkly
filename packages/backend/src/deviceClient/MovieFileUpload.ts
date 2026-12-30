import type { MovieFileUploader } from './MovieFileUploader';
import { uploadMovieFileWithBun } from './MovieFileUploadBun';
import { uploadMovieFileWithNode } from './MovieFileUploadNode';

export const uploadMovieFile: MovieFileUploader = process.versions.bun
  ? uploadMovieFileWithBun
  : uploadMovieFileWithNode;
