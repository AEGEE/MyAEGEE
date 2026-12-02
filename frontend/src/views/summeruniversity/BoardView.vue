<template>
  <div class="tile is-ancestor">
    <div class="tile is-parent">
      <div class="tile is-child">
        <div class="title" role="heading" aria-level="1">Board view</div>

        <div class="field" v-if="boardBodies.length === 1">
          <label>You are currently viewing applications from </label>
          <strong>{{ boardBodies[0].name }}</strong>.
        </div>

        <div class="field" v-if="boardBodies.length > 1">
          <label for="board-body">Select the body to view application from:</label>
          <div class="field">
            <div class="control has-icons-left">
              <div class="select">
                <select id="board-body" v-model="selectedBody">
                  <option v-for="body in boardBodies" v-bind:key="body.id" v-bind:value="body.id">{{ body.name }}</option>
                </select>
              </div>
              <div class="icon is-small is-left">
                <font-awesome-icon icon="globe" />
              </div>
            </div>
          </div>
        </div>

        <div class="subtitle" v-if="boardBodiesLoaded && boardBodies.length === 0">You are not a board member of any body.</div>
        <div class="subtitle" v-if="!selectedBody && boardBodies.length > 0">You haven't selected the antenna yet.</div>

        <div class="notification is-warning" v-if="selectedBody && boardBodies.length > 0">
          <p>To allow for an anonymous selection procedure, please do not provide any personal information here (like the name of the applicant).</p>
        </div>

        <b-table
          :data="applications"
          :row-class="row => calculateClassForApplication(row)"
          :loading="isLoading"
          default-sort="updated_at"
          default-sort-direction="desc"
          v-if="selectedBody && boardBodies.length > 0">
          <b-table-column field="updated_at" label="Date modified" sortable v-slot="props">
            {{ props.row.updated_at | datetime }}
          </b-table-column>

          <b-table-column field="event.name" label="Event" sortable v-slot="props">
            <router-link :to="{ name: 'oms.summeruniversity.view', params: { id: props.row.event.url } }">
              {{ props.row.event.name }}
            </router-link>
          </b-table-column>

          <b-table-column field="first_name" label="Name" sortable v-slot="props">
            <router-link :to="{ name: 'oms.members.view', params: { id: props.row.user_id } }">
              {{ props.row.first_name }} {{ props.row.last_name }}
            </router-link>
          </b-table-column>

          <b-table-column label="View applications" v-slot="props">
            <button type="button" class="button" @click="showModal(props.row)">
              View application
            </button>
          </b-table-column>

          <b-table-column field="status" label="Status" sortable v-slot="props">
            <span v-if="props.row.status === 'accepted'">Accepted</span>
            <span v-if="props.row.status === 'rejected'">Rejected</span>
            <span v-if="props.row.status === 'pending'">Pending</span>
          </b-table-column>

          <b-table-column field="board_comment" label="Board comment" v-slot="props">
            <textarea v-if="canEditComment" class="textarea" v-model="props.row.board_comment" :aria-label="'Board comment for ' + props.row.first_name + ' ' + props.row.last_name" />
            <span v-else>{{ props.row.board_comment }}</span>
          </b-table-column>

          <b-table-column label="Save" :visible="canEditComment" v-slot="props">
            <button type="button" class="button is-primary" @click="submitComment(props.row)">
              <span class="icon"><font-awesome-icon icon="save" /></span>
              <span>Save</span>
            </button>
          </b-table-column>

          <template slot="empty">
            <empty-table-stub />
          </template>
        </b-table>
      </div>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import ViewParticipantModal from './ViewParticipantModal'

export default {
  name: 'BoardView',
  data () {
    return {
      applications: [],
      boardBodies: [],
      localBoardIds: [],
      boardBodiesLoaded: false,
      isLoading: false,
      selectedBody: null,
      // Counts the requests of the page, so an answer for a body chosen before, or one that
      // arrives after the member left, is dropped.
      request: 0
    }
  },
  methods: {
    calculateClassForApplication (pax) {
      switch (pax.status) {
      case 'accepted':
        return 'has-background-success'
      case 'rejected':
        return 'has-background-danger'
      default:
        return ''
      }
    },
    submitComment (application) {
      this.axios.put(this.services['summeruniversity'] + '/single/' + application.event.id + '/applications/' + application.id + '/comment/', {
        board_comment: application.board_comment
      }).then(() => {
        this.$root.showSuccess('Participant comment is updated.')
        application.clean = true
      }).catch((err) => {
        this.$root.showError('Could not update participant comment', err)
      })
    },
    fetchData () {
      if (this.boardBodies.length === 1) {
        this.selectedBody = this.boardBodies[0].id
      }

      /* istanbul ignore if -- only the watcher of selectedBody calls this, once a body is selected */
      if (!this.selectedBody) {
        return
      }

      const bodyId = this.selectedBody
      const request = ++this.request
      this.isLoading = true
      this.axios.get(this.services['summeruniversity'] + '/boardview/' + bodyId).then((response) => {
        if (request !== this.request) return

        this.applications = response.data.data
        this.isLoading = false
      }).catch((err) => {
        if (request !== this.request) return

        this.applications = []
        this.isLoading = false
        this.$root.showError('Error fetching board view data', err)
      })
    },
    showModal (participant) {
      this.axios.get(this.services['summeruniversity'] + '/single/' + participant.event.id + '/applications/' + participant.id).then((response) => {
        this.$buefy.modal.open({
          component: ViewParticipantModal,
          hasModalCard: true,
          ariaLabel: 'View participant',
          props: {
          // When programmatically opening a modal, it doesn't have access to Vue instance
          // and therefore store, services and notifications functions. That's why
          // I'm passing them as props.
          // More info: https://github.com/buefy/buefy/issues/55
            event: participant.event,
            participant: response.data.data
          }
        })
      }).catch((err) => {
        this.$root.showError('Could not fetch the application', err)
      })
    }
  },
  computed: {
    ...mapGetters({ services: 'services', permissions: 'permissions', loginUser: 'user' }),
    canEditComment () {
      return this.localBoardIds.includes(this.selectedBody)
    }
  },
  watch: {
    // The applications of the body chosen before are not shown (nor saved) under another one.
    selectedBody () {
      this.applications = []
      this.fetchData()
    }
  },
  mounted () {
    const request = this.request
    const canViewAllBodies = this.permissions.some(permission => permission.combined === 'global:approve_members:summeruniversity')
    const localBodies = this.axios.post(this.services['core'] + '/my_permissions/', {
      action: 'approve_members',
      object: 'summeruniversity'
    }).then(({ data }) => {
      const boardIds = data.data.flat().map(circle => circle.body_id)
      return this.loginUser ? this.loginUser.bodies.filter(body => boardIds.includes(body.id)) : []
    })
    const allowedLocalBodies = canViewAllBodies ? localBodies.catch(() => []) : localBodies
    const visibleBodies = canViewAllBodies
      ? this.axios.get(this.services['core'] + '/bodies').then(({ data }) => data.data)
      : localBodies

    Promise.all([visibleBodies, allowedLocalBodies]).then(([boardBodies, editableBodies]) => {
      if (request !== this.request) return

      this.localBoardIds = editableBodies.map(body => body.id)
      this.boardBodies = boardBodies
      this.boardBodiesLoaded = true

      if (this.boardBodies.length === 1) {
        this.selectedBody = this.boardBodies[0].id
      }
    }).catch((err) => {
      if (request !== this.request) return

      this.$root.showError('Could not fetch your board bodies', err)
    })
  },
  beforeDestroy () {
    // An answer that arrives after the member left the page is not shown.
    this.request++
  }
}
</script>
