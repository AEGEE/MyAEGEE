import escapeHtml from 'lodash/escape'
import sluggify from './sluggify'

export default {
  showNotification (options) {
    options.duration = options.duration || 3000
    options.type = options.type || 'is-success'

    this.$buefy.toast.open(options)
  },
  showDanger (message) {
    this.showNotification({
      type: 'is-danger',
      message
    })
  },
  showWarning (message) {
    this.showNotification({
      type: 'is-warning',
      message
    })
  },
  showSuccess (message) {
    this.showNotification({
      type: 'is-success',
      message
    })
  },
  showInfo (message) {
    this.showNotification({
      type: 'is-info',
      message
    })
  },
  nullifyIfEmpty (object, key) {
    if (object[key] === '') {
      object[key] = null
    }
  },
  showError (message, error) {
    if (!error) {
      return this.showDanger(message)
    }

    // If error is Axios error and the body has 'message' field in response, return it.
    if (error.response && error.response.data && error.response.data.message) {
      return this.showDanger(`${message}: ${error.response.data.message}`)
    }

    // Otherwise, return error message.
    return this.showDanger(`${message}: ${error.message}`)
  },
  // core mirrors some member changes onto the @aegee.eu account and reports it
  // in google_workspace_message / google_workspace_warning (newline-separated
  // when several accounts were touched). A warning means the Google side needs
  // a manual fix, so it stays open until the admin closes it.
  showGoogleWorkspaceResult (data) {
    if (data.google_workspace_message) {
      this.showSuccess(data.google_workspace_message)
    }
    if (data.google_workspace_warning) {
      this.$buefy.dialog.alert({
        title: 'Google Workspace account not updated',
        message: escapeHtml(data.google_workspace_warning).replace(/\n/g, '<br><br>'),
        type: 'is-warning',
        hasIcon: true,
        icon: 'exclamation-triangle',
        confirmText: 'OK, I will do it by hand',
        canCancel: false
      })
    }
  },
  sluggify
}
