/**
 * L2 Pure Engine: generic tool-argument repair/normalization driven entirely by injected config.
 * Handles key aliasing (without overwriting canonical keys), scalar coercion, single-object wrapping,
 * JSON-string arrays, string block items and conditional aliases. Zero domain field literals in code.
 */

export interface ArgsConditionalAlias {
  whenField: string;
  whenValues: readonly string[];
  aliases: Record<string, string>;
  onlyWhenFieldsAbsent?: readonly string[];
}

export interface ArgsNormalizeConfig {
  aliases: Record<string, string>;
  perToolAliases?: Record<string, Record<string, string>>;
  conditionalAliases?: readonly ArgsConditionalAlias[];
  opAliases?: Record<string, string>;
  opField?: string;
  numericFields: readonly string[];
  booleanFields: readonly string[];
  arrayFields?: readonly string[];
  singleObjectArrayFields?: readonly string[];
  jsonStringArrayFields?: readonly string[];
  blockArrayFields?: readonly string[];
  blockShape?: { typeKey: string; contentKey: string; defaultType: string };
  maxDepth?: number;
  errorCode?: string;
}

export interface ArgsNormalizeSuccess {
  ok: true;
  args: Record<string, unknown>;
  repairs: string[];
}

export interface ArgsNormalizeFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    field?: string;
  };
}

export type ArgsNormalizeResult = ArgsNormalizeSuccess | ArgsNormalizeFailure;

const DEFAULT_MAX_DEPTH = 12;
const DEFAULT_ERROR_CODE = 'TOOL_ARGUMENT_INVALID';
const NUMERIC_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const TRUE_TOKENS = new Set(['true', '1', 'yes']);
const FALSE_TOKENS = new Set(['false', '0', 'no']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasKey(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;
}

function failure(
  config: ArgsNormalizeConfig,
  message: string,
  field?: string
): ArgsNormalizeFailure {
  return {
    ok: false,
    error: {
      code: config.errorCode || DEFAULT_ERROR_CODE,
      message,
      ...(field ? { field } : {}),
    },
  };
}

function remapKeys(
  source: Record<string, unknown>,
  aliases: Record<string, string>,
  repairs: string[],
  path: string
): Record<string, unknown> {
  const keys = Object.keys(source);
  const result: Record<string, unknown> = {};
  const directKeys = keys.filter((k) => {
    const mapped = aliases[k];
    return !mapped || mapped === k;
  });
  const aliasKeys = keys.filter((k) => {
    const mapped = aliases[k];
    return Boolean(mapped) && mapped !== k;
  });
  for (const key of directKeys) {
    const value = source[key];
    if (value === undefined) continue;
    result[key] = value;
  }
  for (const key of aliasKeys) {
    const value = source[key];
    if (value === undefined) continue;
    const target = aliases[key];
    if (hasKey(result, target)) {
      repairs.push(`${path}${key}:dropped_alias`);
      continue;
    }
    result[target] = value;
    repairs.push(`${path}${key}->${target}`);
  }
  return result;
}

function applyConditionalAliases(
  obj: Record<string, unknown>,
  config: ArgsNormalizeConfig,
  repairs: string[],
  path: string
): void {
  const rules = config.conditionalAliases;
  if (!rules || rules.length === 0) return;
  for (const rule of rules) {
    if (!rule || !rule.whenField || !rule.aliases) continue;
    const whenVal = obj[rule.whenField];
    if (typeof whenVal !== 'string' || !rule.whenValues.includes(whenVal)) continue;
    if (rule.onlyWhenFieldsAbsent && rule.onlyWhenFieldsAbsent.some((f) => hasKey(obj, f))) {
      continue;
    }
    for (const [from, to] of Object.entries(rule.aliases)) {
      if (!hasKey(obj, from)) continue;
      if (hasKey(obj, to)) {
        repairs.push(`${path}${from}:dropped_alias`);
        continue;
      }
      obj[to] = obj[from];
      delete obj[from];
      repairs.push(`${path}${from}->${to}`);
    }
  }
}

function coerceNumeric(
  value: unknown,
  config: ArgsNormalizeConfig,
  fieldPath: string
): { ok: true; value: unknown } | { ok: false; result: ArgsNormalizeFailure } {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { ok: false, result: failure(config, `invalid number for ${fieldPath}`, fieldPath) };
    return { ok: true, value };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed && NUMERIC_PATTERN.test(trimmed)) {
      const num = Number(trimmed);
      if (Number.isFinite(num)) return { ok: true, value: num };
    }
    return { ok: false, result: failure(config, `${fieldPath} must be a finite number`, fieldPath) };
  }
  return { ok: false, result: failure(config, `${fieldPath} must be a finite number`, fieldPath) };
}

function coerceBoolean(
  value: unknown,
  config: ArgsNormalizeConfig,
  fieldPath: string
): { ok: true; value: unknown; coerced: boolean } | { ok: false; result: ArgsNormalizeFailure } {
  if (typeof value === 'boolean') return { ok: true, value, coerced: false };
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (TRUE_TOKENS.has(lower)) return { ok: true, value: true, coerced: true };
    if (FALSE_TOKENS.has(lower)) return { ok: true, value: false, coerced: true };
  }
  return { ok: false, result: failure(config, `${fieldPath} must be a boolean`, fieldPath) };
}

function normalizeObject(
  source: Record<string, unknown>,
  config: ArgsNormalizeConfig,
  repairs: string[],
  path: string,
  depth: number,
  isRoot: boolean,
  toolAliases: Record<string, string>
): { ok: true; value: Record<string, unknown> } | { ok: false; result: ArgsNormalizeFailure } {
  const maxDepth = typeof config.maxDepth === 'number' && config.maxDepth > 0 ? config.maxDepth : DEFAULT_MAX_DEPTH;
  if (depth > maxDepth) {
    return { ok: false, result: failure(config, `argument nesting exceeds ${maxDepth}`, path) };
  }
  const rootAliases = isRoot && Object.keys(toolAliases).length > 0
    ? { ...config.aliases, ...toolAliases }
    : config.aliases;
  const obj = remapKeys(source, rootAliases, repairs, path);

  if (config.opField && typeof config.opAliases === 'object' && config.opAliases) {
    const rawOp = obj[config.opField];
    if (typeof rawOp === 'string' && config.opAliases[rawOp]) {
      const mapped = config.opAliases[rawOp];
      if (mapped !== rawOp) {
        obj[config.opField] = mapped;
        repairs.push(`${path}${config.opField}:${rawOp}->${mapped}`);
      }
    }
  }
  applyConditionalAliases(obj, config, repairs, path);

  const numericFields = new Set(config.numericFields || []);
  const booleanFields = new Set(config.booleanFields || []);
  const arrayFields = new Set(config.arrayFields || []);
  const singleObjectFields = new Set(config.singleObjectArrayFields || []);
  const jsonStringFields = new Set(config.jsonStringArrayFields || []);
  const blockFields = new Set(config.blockArrayFields || []);

  for (const key of Object.keys(obj)) {
    const fieldPath = `${path}${key}`;
    let value = obj[key];
    if (value === undefined) continue;

    if (singleObjectFields.has(key) && isPlainObject(value)) {
      value = [value];
      repairs.push(`${fieldPath}:wrap_object`);
    }

    if (jsonStringFields.has(key) && typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          if (Array.isArray(parsed)) {
            value = parsed;
            repairs.push(`${fieldPath}:parse_json`);
          } else if (isPlainObject(parsed) && singleObjectFields.has(key)) {
            value = [parsed];
            repairs.push(`${fieldPath}:parse_json_object`);
          } else if (isPlainObject(parsed)) {
            value = [parsed];
            repairs.push(`${fieldPath}:parse_json_object`);
          } else {
            return { ok: false, result: failure(config, `${fieldPath} must contain a JSON array or object`, fieldPath) };
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return { ok: false, result: failure(config, `invalid JSON in ${fieldPath}: ${msg}`, fieldPath) };
        }
      } else if (arrayFields.has(key)) {
        return { ok: false, result: failure(config, `${fieldPath} must be a JSON array`, fieldPath) };
      }
    }

    if (blockFields.has(key) && isPlainObject(value)) {
      value = [value];
      repairs.push(`${fieldPath}:wrap_object`);
    }
    if (blockFields.has(key) && Array.isArray(value) && config.blockShape) {
      const shape = config.blockShape;
      let converted = false;
      value = value.map((item) => {
        if (typeof item === 'string') {
          converted = true;
          return { [shape.typeKey]: shape.defaultType, [shape.contentKey]: item };
        }
        return item;
      });
      if (converted) repairs.push(`${fieldPath}:string_blocks`);
    }

    if (arrayFields.has(key) && !Array.isArray(value)) {
      if (typeof value === 'string' && !jsonStringFields.has(key)) {
        value = [value];
        repairs.push(`${fieldPath}:wrap_string`);
      } else if (isPlainObject(value)) {
        value = [value];
        repairs.push(`${fieldPath}:wrap_object`);
      } else {
        return { ok: false, result: failure(config, `${fieldPath} must be an array`, fieldPath) };
      }
    }

    if (numericFields.has(key)) {
      const coerced = coerceNumeric(value, config, fieldPath);
      if (!coerced.ok) return { ok: false, result: coerced.result };
      if (coerced.value !== value) repairs.push(`${fieldPath}:number`);
      value = coerced.value;
    } else if (booleanFields.has(key)) {
      const coerced = coerceBoolean(value, config, fieldPath);
      if (!coerced.ok) return { ok: false, result: coerced.result };
      if (coerced.coerced) repairs.push(`${fieldPath}:boolean`);
      value = coerced.value;
    }

    if (Array.isArray(value)) {
      const normalizedItems: unknown[] = [];
      for (let i = 0; i < value.length; i += 1) {
        const item = value[i];
        if (isPlainObject(item)) {
          const nested = normalizeObject(item, config, repairs, `${fieldPath}[${i}].`, depth + 1, false, {});
          if (!nested.ok) return nested;
          normalizedItems.push(nested.value);
        } else {
          normalizedItems.push(item);
        }
      }
      value = normalizedItems;
    } else if (isPlainObject(value)) {
      const nested = normalizeObject(value, config, repairs, `${fieldPath}.`, depth + 1, false, {});
      if (!nested.ok) return nested;
      value = nested.value;
    }

    obj[key] = value;
  }

  return { ok: true, value: obj };
}

export function normalizeToolArguments(
  toolName: string,
  rawArgs: unknown,
  config: ArgsNormalizeConfig
): ArgsNormalizeResult {
  if (!isPlainObject(rawArgs)) {
    return failure(config, 'arguments must be a JSON object');
  }
  const repairs: string[] = [];
  const toolAliases =
    config.perToolAliases && toolName && config.perToolAliases[toolName]
      ? config.perToolAliases[toolName]
      : {};
  const normalized = normalizeObject(rawArgs, config, repairs, '', 0, true, toolAliases);
  if (!normalized.ok) return normalized.result;
  return { ok: true, args: normalized.value, repairs };
}
