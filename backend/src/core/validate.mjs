import { AppError } from './errors.mjs';

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function fail(collection, field, message) {
  throw new AppError('VALIDATION', `Campo inválido em ${collection}.${field}: ${message}`, {
    details: { collection, field },
  });
}

function checkType(collection, field, spec, value) {
  switch (spec.type) {
    case 'string':
    case 'text':
      if (typeof value !== 'string') fail(collection, field, 'esperado texto');
      if (spec.maxLength != null && value.length > spec.maxLength) {
        fail(collection, field, `máximo de ${spec.maxLength} caracteres`);
      }
      if (spec.pattern && !spec.pattern.test(value)) fail(collection, field, 'formato inválido');
      break;
    case 'id':
      if (typeof value !== 'string' || !ID_PATTERN.test(value)) fail(collection, field, 'identificador inválido');
      break;
    case 'enum':
      if (!spec.values.includes(value)) fail(collection, field, `valor deve ser um de: ${spec.values.join(', ')}`);
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) fail(collection, field, 'esperado número');
      if (spec.min != null && value < spec.min) fail(collection, field, `mínimo ${spec.min}`);
      if (spec.max != null && value > spec.max) fail(collection, field, `máximo ${spec.max}`);
      break;
    case 'integer':
      if (!Number.isInteger(value)) fail(collection, field, 'esperado inteiro');
      break;
    case 'boolean':
      if (typeof value !== 'boolean') fail(collection, field, 'esperado booleano');
      break;
    case 'timestamp':
      if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(collection, field, 'data/hora inválida');
      break;
    case 'array':
      if (!Array.isArray(value)) fail(collection, field, 'esperado lista');
      if (spec.maxItems != null && value.length > spec.maxItems) fail(collection, field, `máximo de ${spec.maxItems} itens`);
      break;
    case 'object':
      if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(collection, field, 'esperado objeto');
      break;
    case 'hash':
      if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail(collection, field, 'esperado SHA-256 hexadecimal');
      break;
    case 'any':
      break;
    default:
      fail(collection, field, `tipo de schema desconhecido: ${spec.type}`);
  }
}

/**
 * Validates a document against a collection schema.
 * Returns a normalized copy with defaults applied.
 */
export function validateDocument(collection, schema, doc) {
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new AppError('VALIDATION', `Documento de ${collection} deve ser um objeto.`);
  }
  const out = { ...doc };
  for (const [field, spec] of Object.entries(schema.fields ?? {})) {
    const value = out[field];
    if (value === undefined || value === null) {
      if (spec.default !== undefined) out[field] = structuredClone(spec.default);
      else if (spec.required) fail(collection, field, 'obrigatório');
      continue;
    }
    checkType(collection, field, spec, value);
  }
  return out;
}
