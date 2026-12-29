import VueRouter from 'vue-router'

const { isNavigationFailure } = VueRouter

// For the `.catch()` of a navigation the app starts by itself: one that doesn't happen is no
// error. The router guard may send it elsewhere (a member with an incomplete profile goes to the
// profile page first), a second click may start the same navigation again, or the page asked for
// may be the page shown. Anything that isn't a failure of the navigation (an exception in a guard
// or a page that can't be loaded) is passed on.
export const ignoreNavigationFailure = (error) => {
  if (!isNavigationFailure(error)) {
    throw error
  }
}

// A path on this site: one slash first. A browser reads `//` and `/\` as the start of another
// site's address, and leaves out tabs and newlines before it does.
const PATH_ON_THIS_SITE = /^\/(?![/\\])[^\\\p{Cc}]*$/u

// Where to go after logging in: the page in `?to=`, or the dashboard when that is no path on this
// site. Neither is a `to` given more than once, which comes as a list.
export const afterLogin = ({ to }) => (typeof to === 'string' && PATH_ON_THIS_SITE.test(to) ? to : '/dashboard')
