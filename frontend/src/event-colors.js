export const EVENT_TYPE_COLORS = {
  training: 'var(--green-standard)',
  conference: 'var(--purple-standard)',
  nwm: 'var(--yellow-standard)',
  cultural: 'var(--red-standard)',
  thematic: 'var(--purple-light)'
}

export const SUMMERUNIVERSITY_TYPE_COLORS = {
  regular: 'var(--blue-standard)',
  pilot: 'var(--su-cyan)'
}

export const CALENDAR_COLORS = {
  statutory: 'var(--blue-standard)',
  summeruniversity: 'var(--su-cyan)',
  online: 'var(--grey-light)'
}

const DARK_TEXT_COLORS = {
  'var(--green-standard)': 'var(--grey-dark)',
  'var(--yellow-standard)': 'var(--grey-dark)',
  'var(--grey-light)': 'var(--grey-dark)',
  'var(--su-cyan)': 'var(--blue-dark)'
}

export const eventTextColor = (color) => DARK_TEXT_COLORS[color] || 'var(--white)'
