<template>
  <div class="tile is-ancestor">
    <div class="tile is-parent is-vertical">
      <article class="tile is-child" aria-labelledby="my-codes-title" :aria-busy="isLoading">
        <h1 class="title" id="my-codes-title">My codes claimed</h1>

        <label class="label" for="claim-partner">Partner</label>
        <div class="field has-addons">
          <p class="control">
            <span class="select">
              <select id="claim-partner" v-model="selectedIntegration">
                <option v-for="integration in integrations" v-bind:key="integration.id" :value="integration.id">{{ integration.name }}</option>
              </select>
            </span>
          </p>
          <p class="control">
            <button type="button" class="button is-primary" @click="claimCode()">Claim code!</button>
          </p>

        </div>

        <b-table :data="codes" :loading="isLoading" narrowed>
          <b-table-column field="code" label="Code" v-slot="props">
            {{ props.row.value }}
          </b-table-column>

          <b-table-column field="updated_at" label="Claimed on" v-slot="props">
            {{ props.row.updated_at | datetimeseconds }}
          </b-table-column>

          <b-table-column field="expires_at" label="Expiry" v-slot="{ row }">
            {{ row.expires_at ? formatCodeDate(row.expires_at) : 'Never' }}
            <span v-if="isExpired(row)" class="tag is-warning">Expired</span>
          </b-table-column>

          <b-table-column field="name" label="Partner name" v-slot="props">
            {{ props.row.integration.name }}
          </b-table-column>

          <b-table-column field="description" label="Description" v-slot="props">
            <span v-html="$options.filters.markdown(props.row.integration.description)" />
          </b-table-column>

          <template slot="empty">
            <empty-table-stub />
          </template>
        </b-table>
      </article>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import { formatCodeDate } from './code-dates'

export default {
  name: 'MyDiscountsList',
  data () {
    return {
      codes: [],
      integrations: [],
      selectedIntegration: null,
      isLoading: false
    }
  },
  computed: {
    ...mapGetters(['services'])
  },
  methods: {
    formatCodeDate,
    isExpired (code) {
      return code.expires_at && Date.parse(code.expires_at) <= Date.now()
    },
    claimCode () {
      if (!this.selectedIntegration) {
        return this.$root.showError('Please select a partner first.')
      }

      this.axios.post(this.services['discounts'] + '/integrations/' + this.selectedIntegration + '/claim').then((response) => {
        this.$root.showSuccess('Code is added.')

        // adding integration info
        const integration = this.integrations.find(int => int.id === this.selectedIntegration)
        response.data.data.integration = integration
        this.codes.unshift(response.data.data)
      }).catch((err) => this.$root.showError('Could not claim code', err))
    },
    fetchData () {
      this.isLoading = true

      this.axios.get(this.services['discounts'] + '/codes/mine').then((response) => {
        this.codes = response.data.data

        return this.axios.get(this.services['discounts'] + '/integrations')
      }).then((response) => {
        this.integrations = response.data.data

        // choosing 1st integration to not bother
        if (this.integrations.length > 0) {
          this.selectedIntegration = this.integrations[0].id
        }

        this.isLoading = false
      }).catch((err) => {
        this.isLoading = false
        this.$root.showError('Could not fetch discounts', err)
      })
    }
  },
  mounted () {
    this.fetchData()
  }
}
</script>
