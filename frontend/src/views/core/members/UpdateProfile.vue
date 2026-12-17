<template>
  <div class="tile is-ancestor">
    <div class="tile is-child">
      <template>
        <div class="notification is-danger">
          <div class="content">
            <strong
            >Your profile has the following issues and you have to fix them before using the
              system:</strong
            >
            <ul aria-label="Problems with your profile">
              <li v-for="(error, key) in validationErrors" :key="key">{{ error }}</li>
            </ul>
          </div>
        </div>
      </template>

      <form
        @submit.prevent="saveUser()"
        v-if="validationErrors.privacy || validationErrors.username"
        aria-label="Your profile"
        :aria-busy="isLoading ? 'true' : 'false'"
      >
        <div class="field" v-if="validationErrors.username">
          <label class="label" for="profile-username">Username <span class="has-text-danger">*</span></label>
          <div class="control">
            <input
              id="profile-username"
              v-model="user.username"
              class="input"
              type="text"
              pattern="^(?![0-9._\-]*$)[a-zA-Z0-9._\-]+$"
              title="Username can only contain English letters, numbers, dots and dashes and should contain at least 1 letter."
              placeholder="You will be able to login with it."
            />
          </div>
          <p class="help is-danger" v-if="errors.username">{{ errors.username.join(', ') }}</p>
        </div>

        <div class="field" v-if="validationErrors.privacy">
          <label class="label">
            I agree to the
            <router-link
              target="_blank"
              rel="noopener noreferrer"
              :to="{ name: 'oms.confluence', params: { page_id: 'terms-of-service' } }"
            >Privacy Policy</router-link
            >
            <input type="checkbox" class="checkbox" id="checkbox" v-model="agreedToPrivacyPolicy" />
          </label>
        </div>

        <b-loading :is-full-page="false" :active.sync="isLoading" />

        <div class="field">
          <div class="control">
            <input
              type="submit"
              value="Save user"
              :disabled="isSaving"
              class="button is-primary is-fullwidth"
            />
          </div>
        </div>
      </form>

      <hr v-if="validationErrors.email" />

      <div class="field" v-if="validationErrors.email">
        <label class="label" for="profile-email">Email <span class="has-text-danger">*</span></label>
        <div class="field has-addons">
          <div class="control is-expanded">
            <input id="profile-email" class="input" type="email" v-model="tmpEmail" />
          </div>
          <div class="control">
            <button type="button" class="button is-info" @click="changeEmail(tmpEmail)">Change email</button>
          </div>
        </div>
      </div>

      <hr v-if="validationErrors.bodies" />

      <div class="field" v-if="validationErrors.bodies">
        <label class="label" for="profile-body">
          Body <span class="has-text-danger">*</span>
          <tooltip text="Choose the local you want to join. Its board accepts you as a member." />
        </label>
        <div class="field has-addons">
          <div class="control is-expanded">
            <div class="select is-fullwidth">
              <select id="profile-body" v-model="tmpBodyId">
                <option v-for="body in bodies" v-bind:key="body.id" :value="body.id">
                  {{ body.name }}
                </option>
              </select>
            </div>
          </div>
          <div class="control">
            <button type="button" class="button is-info" :disabled="!tmpBodyId" @click="askToJoinBody(tmpBodyId)">Join body</button>
          </div>
        </div>
        <p class="help">
          Cannot find an AEGEE Local in your city? You can start one yourself.
          <a
            href="https://docs.google.com/document/d/1rQRddt8H3J1RUYMpdxRxuhNqyV3BcP8mV8ykNLNup3o/edit"
            target="_blank"
            rel="noopener noreferrer"
          >This toolkit</a>
          will guide and support you throughout the process. If you have any questions,
          contact us at <a href="mailto:network@aegee.eu">network@aegee.eu</a>.
        </p>
      </div>

      <section v-if="pendingJoinRequests.length" aria-labelledby="pending-join-requests-title">
        <hr />
        <h2 class="label" id="pending-join-requests-title">Your pending join requests</h2>
        <p class="help">
          Each request waits for the board of its body.
          You can use MyAEGEE once a board member has accepted one.
        </p>
        <ul class="pending-join-requests">
          <li class="box" v-for="request in pendingJoinRequests" :key="request.id">
            <div class="pending-join-request-head">
              <p>
                <strong>{{ bodyOf(request).name }}</strong>
                <span class="has-text-grey" v-if="request.created_at">· sent {{ request.created_at | date }}</span>
              </p>
              <div class="buttons">
                <button
                  type="button"
                  class="button is-small is-info"
                  :aria-label="'Edit motivation for ' + bodyOf(request).name"
                  @click="openJoinRequestModal(bodyOf(request), request)"
                >Edit motivation</button>
                <button
                  type="button"
                  class="button is-small is-danger is-outlined"
                  :aria-label="'Withdraw join request to ' + bodyOf(request).name"
                  @click="askToWithdraw(request)"
                >Withdraw</button>
              </div>
            </div>
            <p class="pending-join-request-motivation" v-if="request.motivation">{{ request.motivation }}</p>
            <p class="has-text-grey is-italic" v-else>No motivation given</p>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script>
import escapeHtml from 'src/methods/escape-html'
import pick from 'lodash/pick'
import { mapGetters } from 'vuex'
import moment from 'moment'
import JoinRequestModal from '../bodies/JoinRequestModal.vue'
import { RESTRICTED_EMAILS, ALLOWED_BODY_TYPES, isRestrictedEmail } from '../../../validate-user'

export default {
  name: 'UpdateProfile',
  data () {
    return {
      user: {
        first_name: '',
        last_name: '',
        id: null,
        username: null,
        primary_body_id: null,
        primary_body: null,
        circles: null,
        date_of_birth: null,
        gender: null,
        phone: null,
        privacy_consent: null,
        address: null,
        about_me: null,
        bodies: [],
        join_requests: []
      },
      // Every body, for the names of the join requests; `bodies` are the ones a member may join.
      allBodies: [],
      bodies: [],
      tmpBodyId: null,
      tmpEmail: '',
      errors: {},
      isLoading: true,
      isSaving: false,
      agreedToPrivacyPolicy: false
    }
  },
  methods: {
    saveUser () {
      if (!this.user.privacy_consent && !this.agreedToPrivacyPolicy) {
        return this.$root.showError('You should agree to the Privacy Policy.')
      }

      this.user.privacy_consent = moment().format()

      this.isSaving = true
      this.errors = {}

      const body = pick(this.user, [
        'id',
        'first_name',
        'last_name',
        'username',
        'gender',
        'about_me',
        'address',
        'phone',
        'date_of_birth',
        'privacy_consent'
      ])

      this.axios
        .put(this.services['core'] + '/members/me', body)
        .then(() => {
          this.isSaving = false

          this.$root.showSuccess('User is saved.')

          this.$router.go()
        })
        .catch((err) => {
          this.isSaving = false

          if (err.response && err.response.status === 422) {
            // validation errors
            this.errors = err.response.data.errors
            return this.$root.showError('Some of the user data is invalid.')
          }

          this.$root.showError('Could not save user', err)
        })
    },
    askToJoinBody (bodyId) {
      this.openJoinRequestModal(this.bodies.find((body) => body.id === bodyId), null)
    },
    // Asks to join a body, or, with a join request, changes its motivation.
    openJoinRequestModal (body, joinRequest) {
      this.$buefy.modal.open({
        component: JoinRequestModal,
        hasModalCard: true,
        trapFocus: true,
        ariaLabel: joinRequest ? 'Edit join request' : 'Join body',
        props: {
          // A programmatically opened modal has no access to the store, the services and
          // the notifications, so they are passed (https://github.com/buefy/buefy/issues/55).
          body,
          joinRequest,
          services: this.services,
          showError: this.$root.showError,
          showSuccess: this.$root.showSuccess,
          onSaved: (saved) => this.joinRequestSaved(saved)
        }
      })
    },
    joinRequestSaved (saved) {
      // The member stays here until the board accepts; the list shows the request.
      const index = this.user.join_requests.findIndex((request) => request.id === saved.id)
      if (index === -1) {
        this.user.join_requests.push(saved)
      } else {
        this.user.join_requests.splice(index, 1, saved)
      }
    },
    askToWithdraw (request) {
      const name = this.bodyOf(request).name

      this.$buefy.dialog.confirm({
        title: 'Withdraw join request',
        message: 'Are you sure you want to <b>withdraw</b> your request to join ' + this.escapeHtml(name) + '? You can ask again later.',
        confirmText: 'Withdraw',
        type: 'is-danger',
        hasIcon: true,
        onConfirm: () => this.withdraw(request)
      })
    },
    withdraw (request) {
      this.axios
        .put(this.services['core'] + '/bodies/' + request.body_id + '/join-requests/' + request.id + '/withdraw')
        .then((response) => {
          this.$root.showSuccess('Your join request is withdrawn.')
          this.joinRequestSaved(response.data.data)
        })
        .catch((err) => {
          this.$root.showError('Could not withdraw your join request', err)
        })
    },
    escapeHtml,
    // The body of a join request; one that is gone has no name any more.
    bodyOf (request) {
      return this.allBodies.find((b) => b.id === request.body_id) || { id: request.body_id, name: 'a body' }
    },
    changeEmail (newEmail) {
      if (isRestrictedEmail(newEmail)) {
        return this.$root.showError(
          'Your email can not be in one of the following domains: '
            + RESTRICTED_EMAILS.join(', ').trim()
            + '.'
        )
      }

      this.axios
        .put(this.services['core'] + '/members/me/email', { new_email: newEmail })
        .then(() => {
          this.$root.showSuccess(
            'An email change is triggered. Check your new inbox for a confirmation.'
          )
        })
        .catch((err) => {
          this.$root.showError('Error changing user email', err)
        })
    }
  },
  computed: {
    ...mapGetters({
      services: 'services',
      isValid: 'isValid',
      validationErrors: 'validationErrors'
    }),
    pendingJoinRequests () {
      return this.user.join_requests.filter((request) => request.status === 'pending')
    }
  },
  mounted () {
    if (this.isValid) {
      console.debug('User is valid, redirecting.')
      return this.$router.push({ name: 'oms.dashboard' })
    }

    this.axios
      .get(this.services['core'] + '/members/me')
      .then((response) => {
        this.user = response.data.data

        return this.axios.get(this.services['core'] + '/bodies')
      })
      .then((response) => {
        this.allBodies = response.data.data
        this.bodies = response.data.data.filter((b) => ALLOWED_BODY_TYPES.includes(b.type))
        this.isLoading = false
      })
      .catch((err) => {
        this.isLoading = false
        if (err.response && err.response.status === 404) {
          this.$root.showError('User is not found')
        } else {
          this.$root.showError('Some error happened', err)
        }
      })
  }
}
</script>

<style scoped>
#checkbox {
  margin-left: 0.5vw;
}

.pending-join-requests {
  list-style: none;
  margin: 0.75rem 0 0;
}

.pending-join-request-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.pending-join-request-head .buttons {
  margin-bottom: 0;
}

.pending-join-request-motivation {
  margin-top: 0.5rem;
  white-space: pre-line;
}
</style>
