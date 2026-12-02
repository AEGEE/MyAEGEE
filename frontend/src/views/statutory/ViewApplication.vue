<template>
  <div class="tile is-ancestor" v-if="loginUser">
    <div class="tile is-parent">
      <div class="tile is-child">
        <h1 class="title">See application on {{ event.name }}</h1>

        <div class="tile is-parent" v-if="notFound">
          <div class="tile is-child">
            <div class="subtitle" v-if="$route.params.application_id === 'me'">You haven't applied to this event yet.</div>
            <div class="subtitle" v-else>There is no such application.</div>
          </div>
        </div>

        <div class="tile is-parent" v-if="this.application">
          <div class="tile is-child">
            <p>
              <b v-show="this.application.user_id === this.loginUser.id">You applied from this body:</b>
              <b v-show="this.application.user_id !== this.loginUser.id">Application from the body:</b>
              <router-link class="is-underlined" :to="{ name: 'oms.bodies.view', params: { id: application.body_id } }">
                {{ application.body_name }}
              </router-link>
            </p>
            <p v-show="this.application.user_id !== this.loginUser.id">
              <b>Member name:</b>
              <router-link class="is-underlined" :to="{ name: 'oms.members.view', params: { id: application.user_id } }">
                {{ application.first_name }} {{ application.last_name }}
              </router-link>
            </p>
            <table class="table is-narrow is-fullwidth">
              <thead>
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col">Answer</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Statutory ID</th>
                  <td>{{ application.statutory_id }}</td>
                </tr>
                <tr>
                  <th scope="row">Applied on</th>
                  <td>{{ application.created_at | datetime }}</td>
                </tr>
                <tr>
                  <th scope="row">Updated on</th>
                  <td>{{ application.updated_at | datetime }}</td>
                </tr>
                <tr>
                  <th scope="row">First name</th>
                  <td>{{ application.first_name }}</td>
                </tr>
                <tr>
                  <th scope="row">Last name</th>
                  <td>{{ application.last_name }}</td>
                </tr>
                <tr>
                  <th scope="row">Gender</th>
                  <td>{{ application.gender }}</td>
                </tr>
                <tr>
                  <th scope="row">Date of birth</th>
                  <td>{{ application.date_of_birth }}</td>
                </tr>
                <tr>
                  <th scope="row">Email</th>
                  <td>{{ application.notification_email }}</td>
                </tr>
                <tr>
                  <th scope="row">Nationality</th>
                  <td>{{ application.nationality }}</td>
                </tr>
                <tr>
                  <th scope="row">Meals</th>
                  <td>{{ application.meals }}</td>
                </tr>
                <tr>
                  <th scope="row">Allergies</th>
                  <td>{{ application.allergies }}</td>
                </tr>
                <tr>
                  <th scope="row">Number of {{ eventTypesPlural[event.type] }} visited</th>
                  <td>{{ application.number_of_events_visited | beautify }}</td>
                </tr>
                <tr>
                  <th scope="row">Visa required?</th>
                  <td>{{ application.visa_required | beautify }}</td>
                </tr>
                <tr>
                  <th scope="row">Visa passport number</th>
                  <td>{{ application.visa_passport_number }}</td>
                </tr>
                <tr>
                  <th scope="row">Visa passport issue date</th>
                  <td>{{ application.visa_passport_issue_date }}</td>
                </tr>
                <tr>
                  <th scope="row">Visa passport expiration date</th>
                  <td>{{ application.visa_passport_expiration_date }}</td>
                </tr>
                <tr>
                  <th scope="row">Visa passport issue authority</th>
                  <td>{{ application.visa_passport_issue_authority }}</td>
                </tr>
                <tr>
                  <th scope="row">Place of birth</th>
                  <td>{{ application.visa_place_of_birth }}</td>
                </tr>
                <tr>
                  <th scope="row">Street and house number</th>
                  <td>{{ application.visa_street_and_house }}</td>
                </tr>
                <tr>
                  <th scope="row">Postal code</th>
                  <td>{{ application.visa_postal_code }}</td>
                </tr>
                <tr>
                  <th scope="row">City</th>
                  <td>{{ application.visa_city }}</td>
                </tr>
                <tr>
                  <th scope="row">Country</th>
                  <td>{{ application.visa_country }}</td>
                </tr>
                <tr>
                  <th scope="row">Embassy</th>
                  <td>{{ application.visa_embassy }}</td>
                </tr>
                <tr v-for="(question, index) in event.questions" v-bind:key="index">
                  <th scope="row">{{ question.description }}</th>
                  <td class="has-text-pre-wrap" v-if="can.see_application || can.see_application_incoming">{{ application.answers[index] | beautify }}</td>
                </tr>
              </tbody>
            </table>

            <table class="table is-narrow is-fullwidth">
              <tbody>
                <tr>
                  <th scope="row">Participant type</th>
                  <td v-if="application.participant_type">{{ application.participant_type }}</td>
                  <td v-if="!application.participant_type"><i>Not set yet.</i></td>
                </tr>
                <tr>
                  <th scope="row">Participant order</th>
                  <td v-if="application.participant_order">{{ application.participant_order }}</td>
                  <td v-if="!application.participant_order"><i>Not set yet.</i></td>
                </tr>
                <!--<tr>
                  <th scope="row">Board comment</th>
                  <td v-if="application.board_comment">{{ application.board_comment }}</td>
                  <td v-if="!application.board_comment"><i>Not set yet.</i></td>
                </tr>-->
                <tr>
                  <th scope="row">Confirmed?</th>
                  <td>{{ application.confirmed | beautify }}</td>
                </tr>
                <tr>
                  <th scope="row">Attended?</th>
                  <td>{{ application.attended | beautify }}</td>
                </tr>
                <tr>
                  <th scope="row">JC registered?</th>
                  <td>{{ application.registered | beautify }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Application status -->
        <div class="tile is-parent" v-if="application && !application.cancelled">
          <div class="tile is-child">
            <div class="notification is-warning" v-if="application.status === 'pending'">
              {{ applicationStatusMessage }}
              <span v-if="showOwnDeadlineEditHint">You can still edit it till the application period ends.</span>
            </div>
            <div class="notification is-success" v-if="application.status === 'accepted'">
              <span v-if="isOwnApplication">Congratulations, you have been accepted to the event!</span>
              <span v-else>This application has been accepted to the event.</span>
            </div>
            <div class="notification is-warning" v-if="application.status === 'waiting_list'">
              <span v-if="isOwnApplication">Unfortunately you've been put to a waiting list. Please contact organisers to get more info on that.</span>
              <span v-else>This application is on the waiting list.</span>
            </div>
            <div class="notification is-danger" v-if="application.status === 'rejected'">
              <span v-if="isOwnApplication">Sorry, but you were not accepted to the event.</span>
              <span v-else>This application was not accepted.</span>
            </div>
          </div>
        </div>

        <!-- Cancellation status (if cancelled) -->
        <div class="tile is-parent" v-if="application && application.cancelled">
          <div class="tile is-child">
            <div class="notification is-danger">
              <span v-if="isOwnApplication">Your application is cancelled.</span>
              <span v-else>This application is cancelled.</span>
              <span v-if="showOwnDeadlineCancelHint"> You can uncancel it till the application period ends.</span>
            </div>
          </div>
        </div>

        <!-- Explanation why you cannot apply -->
        <div class="tile is-parent" v-if="notFound && !can.apply">
          <div class="tile is-child">
            <div class="notification is-danger" v-if="applicationPeriod === 'not started'">
              You cannot apply to this event: application period hasn't started yet.
            </div>

            <div class="notification is-danger" v-else-if="applicationPeriod === 'over'">
              You cannot apply to this event: application period is over.
            </div>

            <div class="notification is-danger" v-else>
              You cannot apply to this event right now.
            </div>
          </div>
        </div>

        <div class="tile is-parent" v-if="showOwnDeadlineExpiredMessage">
          <div class="tile is-child">
            <div class="notification is-danger">
              You cannot edit your application anymore: application period is over.
            </div>
          </div>
        </div>

        <b-loading is-full-page="false" :active.sync="isLoading" />

        <hr v-show="can.set_application_cancelled || can.edit_application || can.apply" />

        <div class="buttons" v-show="can.set_application_cancelled || can.edit_application || can.apply">
          <router-link
            :to="{ name: 'oms.statutory.applications.new', params: { id: event.url } }"
            class="button is-warning"
            v-if="!application && can.apply">
            Apply!
          </router-link>

          <router-link
            :to="{ name: 'oms.statutory.applications.edit', params: { id: event.url, application_id: application.id } }"
            class="button is-warning"
            v-if="application && can.edit_application">
            {{ isOwnApplication ? 'Edit your application' : 'Edit application' }}
          </router-link>

          <button
            class="button is-danger"
            @click="askSetCancelled(true)"
            v-if="application && !application.cancelled && can.set_application_cancelled">
            Cancel application
          </button>

          <button
            class="button is-info"
            @click="setCancelled(false)"
            v-if="application && application.cancelled && can.set_application_cancelled">
            Uncancel application
          </button>
        </div>
      </div>
    </div>
  </div>

</template>

<script>
import { mapGetters } from 'vuex'

export default {
  name: 'ViewAplicationStatutory',
  data () {
    return {
      event: {
        name: null,
        questions: []
      },
      eventTypesPlural: {
        agora: 'Agorae',
        epm: 'EPMs',
        spm: 'SPMs'
      },
      application: null,
      // Statutory has no such application (or the member hasn't applied yet).
      notFound: false,
      can: {
        edit: false
      },
      isLoading: false
    }
  },
  computed: {
    ...mapGetters({
      services: 'services',
      loginUser: 'user'
    }),
    isOwnApplication () {
      return this.application && this.application.user_id === this.loginUser.id
    },
    applicationStatusMessage () {
      if (this.isOwnApplication) {
        return 'Your application is recorded, please wait for the organisers to evaluate your application.'
      }

      return 'This application is recorded and waiting for organiser review.'
    },
    applicationPeriod () {
      const now = new Date()
      if (now < this.event.application_period_starts) {
        return 'not started'
      }

      return now > this.event.application_period_ends ? 'over' : 'open'
    },
    showOwnDeadlineEditHint () {
      return this.isOwnApplication && this.can.edit_application && this.event.can_apply
    },
    showOwnDeadlineCancelHint () {
      return this.isOwnApplication && this.can.set_application_cancelled
    },
    showOwnDeadlineExpiredMessage () {
      return this.isOwnApplication
        && this.application
        && !this.application.cancelled
        && !this.can.edit_application
        && new Date() > this.event.application_period_ends
    }
  },
  methods: {
    askSetCancelled (value) {
      this.$buefy.dialog.confirm({
        title: 'Cancel application',
        message: 'Are you sure you want to <b>cancel your application</b>? You can uncancel it only during application period.',
        confirmText: 'Cancel application',
        type: 'is-danger',
        hasIcon: true,
        onConfirm: () => this.setCancelled(value)
      })
    },
    setCancelled (value) {
      this.axios.put(this.services['statutory'] + '/events/' + this.$route.params.id + '/applications/' + this.application.id + '/cancel', {
        cancelled: value
      }).then(() => {
        this.application.cancelled = value
        this.$root.showInfo(value ? 'Application is cancelled.' : 'Application is uncancelled.')
      }).catch((err) => this.$root.showError('Could not cancel application', err))
    }
  },
  mounted () {
    this.isLoading = true
    this.axios.get(this.services['statutory'] + '/events/' + this.$route.params.id).then((response) => {
      this.event = response.data.data
      this.can = response.data.data.permissions

      this.event.application_period_starts = new Date(this.event.application_period_starts)
      this.event.application_period_ends = new Date(this.event.application_period_ends)

      return this.axios.get(this.services['statutory'] + '/events/' + this.$route.params.id + '/applications/' + this.$route.params.application_id).then((application) => {
        this.$set(this, 'application', application.data.data)
        this.can = application.data.data.permissions
        this.isLoading = false
      }).catch((err) => {
        this.isLoading = false
        // if there's no application, just say so, otherwise re-throw the error
        if (!err.response || err.response.status !== 404) {
          throw err
        }

        this.notFound = true
      })
    }).catch((err) => {
      this.isLoading = false
      if (err.response && err.response.status === 404) {
        this.$root.showError('Event is not found')
      } else {
        this.$root.showError('Some error happened', err)
      }

      this.$router.push({ name: 'oms.statutory.list.all' })
    })
  }
}
</script>

<style scoped>
/* Links inside a sentence are told apart from it by more than their colour. */
.is-underlined {
  text-decoration: underline;
}
</style>
