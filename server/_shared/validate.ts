/**
 * Input validation utilities for API handlers
 */

export interface ValidationError {
  field: string
  message: string
}

export class ValidationResult {
  constructor(public errors: ValidationError[] = []) {}

  isValid(): boolean {
    return this.errors.length === 0
  }

  addError(field: string, message: string): void {
    this.errors.push({ field, message })
  }
}

/**
 * Validate string parameter
 */
export function validateString(
  value: unknown,
  field: string,
  options?: { minLength?: number; maxLength?: number; pattern?: RegExp },
): ValidationError | null {
  if (typeof value !== 'string') {
    return { field, message: `${field} must be a string` }
  }

  if (options?.minLength && value.length < options.minLength) {
    return { field, message: `${field} must be at least ${options.minLength} characters` }
  }

  if (options?.maxLength && value.length > options.maxLength) {
    return { field, message: `${field} must be at most ${options.maxLength} characters` }
  }

  if (options?.pattern && !options.pattern.test(value)) {
    return { field, message: `${field} format is invalid` }
  }

  return null
}

/**
 * Validate number parameter
 */
export function validateNumber(
  value: unknown,
  field: string,
  options?: { min?: number; max?: number; integer?: boolean },
): ValidationError | null {
  if (typeof value !== 'number' || isNaN(value)) {
    return { field, message: `${field} must be a number` }
  }

  if (options?.integer && !Number.isInteger(value)) {
    return { field, message: `${field} must be an integer` }
  }

  if (options?.min !== undefined && value < options.min) {
    return { field, message: `${field} must be at least ${options.min}` }
  }

  if (options?.max !== undefined && value > options.max) {
    return { field, message: `${field} must be at most ${options.max}` }
  }

  return null
}

/**
 * Validate URL
 */
export function validateUrl(
  value: unknown,
  field: string,
  allowedProtocols: string[] = ['http', 'https'],
): ValidationError | null {
  if (typeof value !== 'string') {
    return { field, message: `${field} must be a string` }
  }

  try {
    const url = new URL(value)
    const protocol = url.protocol.replace(':', '')
    if (!allowedProtocols.includes(protocol)) {
      return { field, message: `${field} protocol must be one of: ${allowedProtocols.join(', ')}` }
    }
    return null
  } catch {
    return { field, message: `${field} must be a valid URL` }
  }
}

/**
 * Validate enum value
 */
export function validateEnum(
  value: unknown,
  field: string,
  allowedValues: string[],
): ValidationError | null {
  if (!allowedValues.includes(String(value))) {
    return { field, message: `${field} must be one of: ${allowedValues.join(', ')}` }
  }
  return null
}

/**
 * Sanitize string to prevent XSS
 */
export function sanitizeString(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}

/**
 * Validate query parameters from URL
 */
export function validateQueryParams(
  params: Record<string, string | string[] | undefined>,
  schema: Record<
    string,
    { type: 'string' | 'number' | 'enum'; required?: boolean; options?: unknown }
  >,
): ValidationResult {
  const result = new ValidationResult()

  for (const [field, config] of Object.entries(schema)) {
    const value = params[field]

    if (config.required && (value === undefined || value === '')) {
      result.addError(field, `${field} is required`)
      continue
    }

    if (value === undefined || value === '') {
      continue
    }

    const stringValue = Array.isArray(value) ? value[0] : value

    if (config.type === 'string') {
      const error = validateString(stringValue, field)
      if (error) result.addError(error.field, error.message)
    } else if (config.type === 'number') {
      const num = Number(stringValue)
      const error = validateNumber(num, field)
      if (error) result.addError(error.field, error.message)
    } else if (config.type === 'enum' && config.options) {
      const error = validateEnum(stringValue, field, config.options as string[])
      if (error) result.addError(error.field, error.message)
    }
  }

  return result
}
