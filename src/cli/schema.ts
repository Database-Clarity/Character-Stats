import { writeFile } from 'node:fs/promises';
import { generateDeclarations, generateSchema, serializeSchema } from '../core';

const schema = generateSchema();
const schemaText = serializeSchema(schema);
const declarations = generateDeclarations(schema);
await writeFile('schema.json', schemaText);
await writeFile('character-stats.d.ts', declarations);
console.log('Generated schema.json and character-stats.d.ts');
