<template>
  <div class="tile is-ancestor">
    <div class="tile is-parent is-vertical">
      <article class="tile is-child">
        <h4 class="title">Members</h4>
        <div class="field">
          <label class="label" for="body-members-search">Search</label>
          <div class="control">
            <input id="body-members-search" class="input" type="text" v-model="query" placeholder="Search" @input="refetch()">
          </div>
        </div>

        <div class="field is-grouped is-grouped-multiline" v-if="can.addMembers || can.create">
          <div class="control" v-if="can.addMembers">
            <button type="button" @click="openAddMemberModal()" class="button is-primary">Add member</button>
          </div>
          <div class="control" v-if="can.create">
            <router-link :to="{ name: 'oms.bodies.new_member', params: { id: $route.params.id } }" class="button is-primary">Create member</router-link>
          </div>
          <div class="control" v-if="can.create">
            <router-link :to="{ name: 'oms.bodies.bulk_import', params: { id: $route.params.id } }" class="button is-primary">Bulk import members</router-link>
          </div>
        </div>

        <p>Total members: {{ members.length }}</p>

        <div role="region" aria-label="Members of the body" :aria-busy="isLoading ? 'true' : 'false'">
          <b-table
            :data="members"
            :loading="isLoading"
            paginated
            v-bind="pagerLabels"
            :per-page="limit"
            default-sort="user.first_name"
            default-sort-direction="asc">
            <b-table-column field="user.first_name" label="First and last name" sortable v-slot="props">
              <div class="member-name">
                <figure class="image is-32x32 member-picture">
                  <img v-if="props.row.user.image" class="is-rounded" :src="services['core-static'] + '/headimages/' + props.row.user.image" alt="" />
                  <span v-else class="member-initials" aria-hidden="true">{{ getInitials(props.row.user) }}</span>
                </figure>
                <router-link :to="{ name: 'oms.members.view', params: { id: props.row.user_id } }" v-if="can.viewMember">
                  {{ props.row.user.first_name }} {{ props.row.user.last_name }}
                </router-link>
                <span v-if="!can.viewMember">
                  {{ props.row.user.first_name }} {{ props.row.user.last_name }}
                </span>
              </div>
            </b-table-column>

            <b-table-column field="comment" label="Comment" v-slot="props">
              {{ props.row.comment }}
            </b-table-column>

            <b-table-column field="lastPaymentExpires" sortable :custom-sort="sortByLastPayment" label="Last payment exp. date" centered :visible="can.viewPayment && body.pays_fees" v-slot="props">
              <span v-if="props.row.payments && props.row.payments.length > 0">{{ getLastPaymentExpiration(props.row) | date }}</span>
            </b-table-column>

            <b-table-column label="View payments" centered :visible="(can.viewPayment || can.createPayment) && body.pays_fees" v-slot="props">
              <button type="button" class="button is-small is-primary" @click="openListFeePaymentsModal(props.row)">
                <span class="icon"><font-awesome-icon icon="dollar-sign" /></span>
                <span>View or manage payments</span>
              </button>
            </b-table-column>

            <b-table-column label="Add payment" centered :visible="can.createPayment && body.pays_fees" v-slot="props">
              <button type="button" class="button is-small is-primary" @click="openAddFeePaymentModal(props.row)">
                <span class="icon"><font-awesome-icon icon="dollar-sign" /></span>
                <span>Add fee payment</span>
              </button>
            </b-table-column>

            <b-table-column label="Edit" centered :visible="can.edit" v-slot="props">
              <button type="button" class="button is-small is-warning" @click="askToChangeComment(props.row)">
                <span class="icon"><font-awesome-icon icon="edit" /></span>
                <span>Edit</span>
              </button>
            </b-table-column>

            <b-table-column label="Delete" centered :visible="can.delete" v-slot="props">
              <button type="button" class="button is-small is-danger" @click="askDeleteMember(props.row)">
                <span class="icon"><font-awesome-icon icon="minus" /></span>
                <span>Delete</span>
              </button>
            </b-table-column>

            <template slot="empty">
              <empty-table-stub />
            </template>
          </b-table>
        </div>
      </article>
    </div>
  </div>
</template>

<script>
import escapeHtml from 'src/methods/escape-html'
import { mapGetters } from 'vuex'
import ListFeePaymentsModal from './ListFeePaymentsModal'
import AddFeePaymentModal from './AddFeePaymentModal'
import AddMemberModal from './AddMemberModal'

export default {
  name: 'BodyMembersList',
  data () {
    return {
      members: [],
      payments: [],
      body: { pays_fees: false },
      isLoading: false,
      query: '',
      source: null,
      permissions: [],
      can: {
        edit: false,
        delete: false,
        addMembers: false,
        create: false,
        viewMember: false,
        viewPayment: false,
        createPayment: false,
        deletePayment: false
      },
      PAST_DATE_PLACEHOLDER: '1900-01-1',
      // Names for the buttons of the table's pager.
      pagerLabels: {
        'aria-next-label': 'Next page',
        'aria-previous-label': 'Previous page',
        'aria-page-label': 'Page',
        'aria-current-label': 'Current page'
      }
    }
  },
  computed: {
    queryObject () {
      return this.query ? { query: this.query } : {}
    },
    ...mapGetters(['services'])
  },
  methods: {
    openListFeePaymentsModal (member) {
      this.$buefy.modal.open({
        component: ListFeePaymentsModal,
        hasModalCard: true,
        ariaLabel: 'Fee payments for ' + member.user.first_name + ' ' + member.user.last_name,
        props: {
          member,
          canDelete: this.can.deletePayment,
          route: this.$route,
          services: this.services,
          root: this.$root
        }
      })
    },
    openAddFeePaymentModal (member) {
      this.$buefy.modal.open({
        component: AddFeePaymentModal,
        hasModalCard: true,
        ariaLabel: 'Add fee payment for ' + member.user.first_name + ' ' + member.user.last_name,
        props: {
          // When programmatically opening a modal, it doesn't have access to Vue instance
          // and therefore store, services and notifications functions. That's why
          // I'm passing them as props.
          // More info: https://github.com/buefy/buefy/issues/55
          member,
          body: this.body,
          services: this.services,
          showError: this.$root.showError,
          showSuccess: this.$root.showSuccess
        }
      })
    },
    openAddMemberModal () {
      this.$buefy.modal.open({
        component: AddMemberModal,
        hasModalCard: true,
        ariaLabel: 'Add member',
        props: {
          // When programmatically opening a modal, it doesn't have access to Vue instance
          // and therefore store, services and notifications functions. That's why
          // I'm passing them as props.
          // More info: https://github.com/buefy/buefy/issues/55
          body: this.body,
          services: this.services,
          showError: this.$root.showError,
          showSuccess: this.$root.showSuccess,
          router: this.$router
        }
      })
    },
    getInitials (user) {
      return [user.first_name, user.last_name]
        .map((name) => (name || '').trim().charAt(0))
        .join('')
        .toUpperCase()
    },
    getLastPaymentExpiration (member) {
      return member.payments[member.payments.length - 1].expires
    },
    sortByLastPayment (first, second, isAsc) {
      // Members without payments count as having paid long ago.
      const expires = (member) => (member.payments && member.payments.length ? this.getLastPaymentExpiration(member) : this.PAST_DATE_PLACEHOLDER)
      const order = expires(first).localeCompare(expires(second))
      return isAsc ? order : -order
    },
    askDeleteMember (member) {
      const message = 'Are you sure you want to <b>delete</b> '
        + escapeHtml(member.user.first_name + ' ' + member.user.last_name)
        + ' from this body? This action cannot be undone.'

      this.$buefy.dialog.confirm({
        title: 'Deleting a member',
        message,
        confirmText: 'Delete member',
        type: 'is-danger',
        hasIcon: true,
        onConfirm: () => this.deleteMember(member)
      })
    },
    deleteMember (member) {
      this.axios.delete(this.services['core'] + '/bodies/' + this.$route.params.id + '/members/' + member.id).then(() => {
        this.$root.showSuccess('Member is deleted.')

        const index = this.members.findIndex(m => m.id === member.id)
        this.members.splice(index, 1)
      }).catch((err) => this.$root.showError('Could not delete member', err))
    },
    askToChangeComment (member) {
      this.$buefy.dialog.prompt({
        title: 'Change comment',
        message: 'The comment on ' + escapeHtml(member.user.first_name + ' ' + member.user.last_name) + ' in this body. Leave it empty to remove it.',
        confirmText: 'Save comment',
        inputAttrs: {
          value: member.comment || '',
          placeholder: 'Comment',
          required: false
        },
        onConfirm: (comment) => this.changeComment(member, comment)
      })
    },
    changeComment (member, comment) {
      this.isLoading = true
      this.axios.put(this.services['core'] + '/bodies/' + this.$route.params.id + '/members/' + member.id, {
        comment
      }).then(() => {
        this.$root.showSuccess('Comment is set.')
        member.comment = comment
        this.isLoading = false
      }).catch((err) => {
        this.isLoading = false

        this.$root.showError('Error updating user comment', err)
      })
    },
    refetch () {
      this.members = []
      this.fetchData()
    },
    fetchData () {
      this.isLoading = true
      if (this.source) this.source.cancel()
      this.source = this.axios.CancelToken.source()

      this.axios.get(this.services['core'] + '/bodies/' + this.$route.params.id, {
        cancelToken: this.source.token
      }).then((response) => {
        this.body = response.data.data

        return this.axios.get(this.services['core'] + '/bodies/' + this.$route.params.id + '/members', {
          params: this.queryObject,
          cancelToken: this.source.token
        })
      }).then((response) => {
        this.members = this.members.concat(response.data.data)

        return this.axios.get(this.services['core'] + '/bodies/' + this.$route.params.id + '/my_permissions', {
          cancelToken: this.source.token
        })
      }).then((response) => {
        this.permissions = response.data.data

        this.can.edit = this.permissions.some(permission => permission.combined.endsWith('update_member:body'))
        this.can.delete = this.permissions.some(permission => permission.combined.endsWith('delete_member:body'))
        this.can.addMembers = this.permissions.some(permission => permission.combined.endsWith('add_member:body'))
          && this.permissions.some(permission => permission.combined === 'global:search:member')
        this.can.create = this.permissions.some(permission => permission.combined.endsWith('create_member:body'))
        this.can.viewMember = this.permissions.some(permission => permission.combined.endsWith('view:member'))
        this.can.viewPayment = this.permissions.some(permission => permission.combined.endsWith('view:payment'))
        this.can.createPayment = this.permissions.some(permission => permission.combined.endsWith('create:payment'))
        this.can.deletePayment = this.permissions.some(permission => permission.combined.endsWith('delete:payment'))

        if (!this.can.viewPayment || !this.body.pays_fees) {
          this.isLoading = false
          return
        }

        // If you can see payments, fetch them.
        return this.axios.get(this.services['core'] + '/bodies/' + this.$route.params.id + '/payments', {
          cancelToken: this.source.token
        }).then((paymentsResponse) => {
          this.payments = paymentsResponse.data.data

          for (const member of this.members) {
            const paymentsForMember = this.payments
              .filter(payment => payment.user_id === member.user_id)
              .sort((a, b) => a.expires.localeCompare(b.expires))
            this.$set(member, 'payments', paymentsForMember)
          }

          this.isLoading = false
        })
      })
        .catch((err) => {
          if (this.axios.isCancel(err)) {
            return
          }

          this.isLoading = false
          this.$root.showError('Could not fetch members', err)
        })
    }
  },
  mounted () {
    this.fetchData()
  }
}
</script>

<style scoped>
.member-name {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.member-picture {
  flex-shrink: 0;
}

.member-picture img {
  height: 100%;
  object-fit: cover;
}

.member-initials {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background-color: var(--blue-light);
  color: var(--blue-dark);
  font-size: 0.75rem;
  font-weight: 600;
}
</style>
