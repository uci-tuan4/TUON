import { convert } from './model.js';

self.onmessage = ({ data: source }) => {
  try {
    self.postMessage(convert(source));
  } catch (error) {
    self.postMessage({ error: error.message, line: error.line, column: error.column });
  }
};
