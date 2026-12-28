const GREY_DARK = 'var(--grey-dark)'
const WHITE = 'var(--white)'

export const THEMES = [
  { key: 'blue', label: 'Blue', background: 'var(--blue-standard)', color: WHITE },
  { key: 'blue-dark', label: 'Dark blue', background: 'var(--blue-dark)', color: WHITE },
  { key: 'purple', label: 'Purple', background: 'var(--purple-standard)', color: WHITE },
  { key: 'red', label: 'Red', background: 'var(--red-standard)', color: WHITE },
  { key: 'grey', label: 'Dark grey', background: GREY_DARK, color: WHITE },
  { key: 'yellow', label: 'Yellow', background: 'var(--yellow-standard)', color: GREY_DARK },
  { key: 'green', label: 'Light green', background: 'var(--green-light)', color: GREY_DARK }
]

export function themeStyle (key) {
  const theme = THEMES.find(item => item.key === key) || THEMES.find(item => item.key === 'grey')
  return { background: theme.background, color: theme.color }
}

export function isInternal (url) {
  return typeof url === 'string' && url.startsWith('/')
}

export function canManageResources (permissions) {
  return Array.isArray(permissions) && permissions.some(permission => permission.combined === 'global:manage:resources')
}
