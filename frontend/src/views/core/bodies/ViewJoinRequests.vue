<template>
  <div class="tile is-ancestor">
    <div class="tile is-parent is-vertical">
      <article class="tile is-child">
        <h4 class="title">Join requests</h4>
        <div class="field">
          <label class="label" for="join-requests-search">Search</label>
          <div class="field has-addons">
            <div class="control is-expanded">
              <input id="join-requests-search" class="input" type="text" v-model="query" placeholder="Search" @input="refetch()">
            </div>
            <div class="control">
              <button type="button" class="button is-info" @click="displayAccepted = !displayAccepted; refetch()">
                {{ this.displayAccepted ? 'Display only pending join requests' : 'Display all join requests' }}
              </button>
            </div>
          </div>
        </div>

        <b-table :data="members" :loading="isLoading" narrowed>
          <b-table-column field="user.first_name" label="Name and surname" sortable v-slot="props">
            <router-link :to="{ name: 'oms.members.view', params: { id: props.row.user_id } }">
              {{ props.row.user.first_name }} {{ props.row.user.last_name }}
            </router-link>
          </b-table-column>

          <b-table-column field="motivation" label="Motivation" v-slot="props">
            {{ props.row.motivation }}
            <span class="help" v-if="wasEdited(props.row)">Edited {{ props.row.updated_at | datetime }}</span>
          </b-table-column>

          <b-table-column field="created_at" label="Date" sortable v-slot="props">
            {{ props.row.created_at | datetime }}
          </b-table-column>

          <b-table-column field="status" label="Status" v-slot="props">
            <span :class="['tag', statusClass(props.row.status)]">{{ props.row.status | capitalize }}</span>
          </b-table-column>

          <b-table-column label="Approve" :visible="canProcess" v-slot="props">
            <div class="field" v-if="props.row.status === 'pending'">
              <div class="control">
                <button type="button" class="button is-small is-info" @click="askSetMemberApproved(props.row, true)">
                  <span class="icon"><font-awesome-icon icon="check" /></span>
                  <span>Approve</span>
                </button>
              </div>
            </div>
          </b-table-column>

          <b-table-column label="Reject" :visible="canProcess" v-slot="props">
            <div class="field" v-if="props.row.status === 'pending'">
              <div class="control">
                <button type="button" class="button is-small is-danger" @click="askSetMemberApproved(props.row, false)">
                  <span class="icon"><font-awesome-icon icon="times" /></span>
                  <span>Reject</span>
                </button>
              </div>
            </div>
          </b-table-column>

          <template slot="empty">
            <empty-table-stub />
          </template>
        </b-table>

        <div class="field">
          <button
            class="button is-primary is-fullwidth"
            :class="{ 'is-loading': isLoading }"
            :disabled="isLoading"
            v-show="canLoadMore"
            @click="fetchData()">Load more join requests</button>
        </div>
      </article>
    </div>
  </div>
</template>

<script>
import escapeHtml from 'src/methods/escape-html'
import { mapGetters } from 'vuex'

export default {
  name: 'JoinRequestsList',
  data () {
    return {
      members: [],
      canProcess: false,
      isLoading: false,
      displayAccepted: true,
      query: '',
      limit: 30,
      offset: 0,
      canLoadMore: true,
      source: null
    }
  },
  computed: {
    queryObject () {
      const queryObj = {
        limit: this.limit,
        offset: this.offset
      }

      if (this.query) queryObj.query = this.query
      if (!this.displayAccepted) queryObj.status = 'pending'
      return queryObj
    },
    ...mapGetters(['services'])
  },
  methods: {
    statusClass (status) {
      return { pending: 'is-warning', approved: 'is-success' }[status] || 'is-light'
    },
    // Only the member changes a pending request, and only its motivation.
    wasEdited (request) {
      return request.status === 'pending'
        && new Date(request.updated_at).getTime() - new Date(request.created_at).getTime() > 1000
    },
    askSetMemberApproved (member, approved) {
      const title = (approved ? 'Approve' : 'Reject') + ' ' + member.user.first_name + ' ' + member.user.last_name
      const message = 'Are you sure you want to <b>'
        + (approved ? 'approve' : 'reject')
        + '</b> '
        + escapeHtml(member.user.first_name + ' ' + member.user.last_name) + '?'
      const type = approved ? 'is-info' : 'is-danger'

      this.$buefy.dialog.confirm({
        title,
        message,
        confirmText: title,
        type,
        hasIcon: true,
        onConfirm: () => this.setMemberApproved(member, approved)
      })
    },
    setMemberApproved (member, approved) {
      const newStatus = approved ? 'approved' : 'rejected'
      this.axios.put(this.services['core'] + '/bodies/' + this.$route.params.id + '/join-requests/' + member.id + '/status', {
        status: newStatus
      }).then(() => {
        this.$root.showSuccess('Join request is ' + newStatus + '.')
        if (approved) {
          member.status = newStatus
        } else {
          const index = this.members.findIndex(m => m.id === member.id)
          this.members.splice(index, 1)
        }
      }).catch((err) => this.$root.showError('Could not process join request', err))
    },
    refetch () {
      this.members = []
      this.offset = 0
      this.canLoadMore = true
      this.fetchData()
    },
    fetchData () {
      this.isLoading = true
      if (this.source) this.source.cancel()
      this.source = this.axios.CancelToken.source()

      this.axios.get(this.services['core'] + '/bodies/' + this.$route.params.id + '/join-requests', {
        params: this.queryObject, cancelToken: this.source.token
      }).then((response) => {
        this.members = this.members.concat(response.data.data)
        this.offset += this.limit
        this.canLoadMore = response.data.data.length === this.limit
        this.isLoading = false
      }).catch((err) => {
        if (this.axios.isCancel(err)) {
          return
        }

        this.$root.showError('Could not fetch join requests', err)
        this.isLoading = false
      })
    }
  },
  mounted () {
    this.axios.get(this.services['core'] + '/bodies/' + this.$route.params.id + '/my_permissions').then(({ data }) => {
      this.canProcess = data.data.some(permission => permission.combined.endsWith('process:join_request'))
    }).catch(() => {
      this.canProcess = false
    })
    this.fetchData()
  }
}
</script>
