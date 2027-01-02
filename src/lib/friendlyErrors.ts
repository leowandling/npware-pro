export interface FriendlyError {
  title: string
  message: string
}

/**
 * Translates PostgreSQL / Supabase cryptic database errors into user-friendly plain-English messages.
 */
export function formatDbError(
  err: unknown,
  fallback = 'An unexpected database error occurred. Please check your inputs and try again.'
): FriendlyError {
  if (!err) {
    return { title: 'Error', message: fallback }
  }

  const errObj = err as { code?: string; message?: string; details?: string; hint?: string }
  const code = String(errObj.code || '')
  const msg = String(errObj.message || errObj.details || '').toLowerCase()

  if (code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint')) {
    if (msg.includes('crew_members_email_key') || msg.includes('email')) {
      return {
        title: 'Email Already in Use',
        message:
          'That email address is already assigned to another employee on the roster. Please enter a different email address or clear the email field before saving.',
      }
    }
    if (msg.includes('crew_members_phone_key') || msg.includes('phone')) {
      return {
        title: 'Phone Number Already in Use',
        message:
          'That phone number is already assigned to another employee on the roster. Please check for a duplicate profile or enter a unique phone number.',
      }
    }
    return {
      title: 'Duplicate Record',
      message:
        'A record with these details already exists. Please update the existing entry instead of creating a duplicate.',
    }
  }

  if (
    code === '23514' ||
    msg.includes('check constraint') ||
    msg.includes('crew_members_roster_classification_check')
  ) {
    return {
      title: 'Invalid Selection',
      message:
        'One of the selected dropdown values is not valid. Please choose an option from the dropdown list and try again.',
    }
  }

  if (code === '23503' || msg.includes('foreign key') || msg.includes('violates foreign key constraint')) {
    return {
      title: 'Record Still in Use',
      message:
        'This record cannot be removed or changed because it is still linked to active jobs, shifts, or rate sheets.',
    }
  }

  if (code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    return {
      title: 'Permission Required',
      message:
        'Your current account role does not have permission to make this change. Contact a local Admin if you need access.',
    }
  }

  let cleanMsg = errObj.message || fallback
  cleanMsg = cleanMsg.replace(/^[0-9A-Z]{5}:\s*/, '')
  const lowerClean = cleanMsg.toLowerCase()
  if (
    lowerClean.includes('violates ') ||
    lowerClean.includes('relation "') ||
    lowerClean.includes('column "') ||
    lowerClean.includes('syntax error') ||
    lowerClean.includes('invalid input syntax') ||
    lowerClean.includes('null value in column') ||
    lowerClean.includes('pgrst') ||
    lowerClean.includes('postgrest') ||
    lowerClean.includes('postgres') ||
    lowerClean.includes('supabase') ||
    lowerClean.includes('jwt') ||
    lowerClean.includes('schema cache') ||
    lowerClean.includes('operator does not exist') ||
    lowerClean.includes('sql')
  ) {
    cleanMsg = fallback
  }

  return {
    title: 'Unable to Save',
    message: cleanMsg,
  }
}
