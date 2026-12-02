<template>
  <article aria-labelledby="manage-codes-title" :aria-busy="isLoading || isSaving">
    <router-link :to="{ name: 'oms.discounts.list' }">Back to integrations</router-link>
    <h1 id="manage-codes-title" class="title">Codes for {{ integration.name }}</h1>

    <template v-if="meta">
      <ul class="tags" aria-label="Code counts">
        <li class="tag" v-for="(label, state) in states" :key="state">{{ label }}: {{ meta.counts[state] }}</li>
      </ul>

      <div class="field is-grouped is-grouped-multiline">
        <div class="control">
          <label for="code-state" class="label">State</label>
          <div class="select">
            <select id="code-state" v-model="state" :disabled="busy" @change="loadCodes(1)">
              <option value="">All states</option>
              <option v-for="(label, state) in states" :key="state" :value="state">{{ label }}</option>
            </select>
          </div>
        </div>
        <div class="control">
          <label for="code-sort" class="label">Sort by</label>
          <div class="select">
            <select id="code-sort" v-model="sort" :disabled="busy" @change="loadCodes(1)">
              <option value="id">Added order</option>
              <option value="value">Code value</option>
              <option value="expires_at">Expiry</option>
              <option value="archived_at">Archive time</option>
              <option value="claimed_at">Claim time</option>
            </select>
          </div>
        </div>
      </div>

      <b-table v-if="codes.length" :data="codes" :loading="isLoading" narrowed>
        <b-table-column field="value" label="Code" v-slot="{ row }">
          <span class="code-value">{{ row.value }}</span>
        </b-table-column>
        <b-table-column field="state" label="State" v-slot="{ row }">
          {{ states[row.state] }}
        </b-table-column>
        <b-table-column field="expires_at" label="Expiry" v-slot="{ row }">
          {{ row.expires_at ? formatCodeDate(row.expires_at) : 'Never' }}
        </b-table-column>
        <b-table-column field="claimed_at" label="Claimed on" v-slot="{ row }">
          {{ row.claimed_at ? formatCodeDate(row.claimed_at) : '—' }}
        </b-table-column>
        <b-table-column field="archived_at" label="Archived on" v-slot="{ row }">
          {{ row.archived_at ? formatCodeDate(row.archived_at) : '—' }}
        </b-table-column>
        <b-table-column label="Action" v-slot="{ row }">
          <button
            v-if="!row.claimed"
            class="button is-small"
            type="button"
            :disabled="busy"
            :aria-label="actionLabel(row) + ' code ' + row.value"
            @click="changeArchive({ id: row.id }, row.state !== 'archived')">
            {{ actionLabel(row) }}
          </button>
        </b-table-column>
      </b-table>
      <p v-else class="mb-3">No codes match.</p>

      <nav class="buttons" aria-label="Code pages">
        <button type="button" class="button" :disabled="busy || meta.page === 1" @click="loadCodes(meta.page - 1)">Previous page</button>
        <button type="button" class="button" :disabled="busy || meta.page >= meta.total_pages" @click="loadCodes(meta.page + 1)">Next page</button>
        <span class="mb-2">Page {{ meta.page }} of {{ meta.total_pages }}</span>
      </nav>

      <section aria-labelledby="bulk-codes-title" class="mt-5">
        <h2 class="title is-5" id="bulk-codes-title">Bulk archive or unarchive</h2>
        <div class="field">
          <label for="bulk-code-values" class="label">Code values</label>
          <textarea
            id="bulk-code-values"
            class="textarea"
            rows="4"
            v-model="rawValues"
            :disabled="busy"
            aria-describedby="bulk-code-help" />
          <p id="bulk-code-help" class="help">Enter one code per line.</p>
        </div>
        <div class="buttons">
          <button class="button" type="button" :disabled="busy || !values.length" @click="changeArchive({ values }, true)">Archive by value</button>
          <button class="button" type="button" :disabled="busy || !values.length" @click="changeArchive({ values }, false)">Unarchive by value</button>
          <button class="button is-warning" type="button" :disabled="busy" @click="archiveAll">Archive all unclaimed</button>
        </div>
      </section>
    </template>
    <p v-else-if="isLoading" role="status">Loading codes…</p>
  </article>
</template>

<script>
import { mapGetters } from 'vuex'
import { formatCodeDate } from './code-dates'

export default {
  name: 'IntegrationCodes',
  data () {
    return {
      integration: { name: 'integration' },
      states: { free: 'Free', claimed: 'Claimed', expired: 'Expired', archived: 'Archived' },
      codes: [],
      meta: null,
      state: '',
      sort: 'id',
      rawValues: '',
      isLoading: true,
      isSaving: false
    }
  },
  computed: {
    ...mapGetters(['services']),
    integrationUrl () {
      return `${this.services.discounts}/integrations/${encodeURIComponent(this.$route.params.id)}`
    },
    values () {
      return this.rawValues.split('\n').map(value => value.trim()).filter(Boolean)
    },
    busy () {
      return this.isLoading || this.isSaving
    }
  },
  methods: {
    formatCodeDate,
    actionLabel (row) {
      return row.state === 'archived' ? 'Unarchive' : 'Archive'
    },
    async loadCodes (page) {
      this.isLoading = true
      try {
        const params = { page, sort: this.sort }
        if (this.state) params.state = this.state
        const url = this.integrationUrl + '/codes'
        let { data } = await this.axios.get(url, { params })
        if (page > data.meta.total_pages) {
          params.page = data.meta.total_pages
          const lastPage = await this.axios.get(url, { params })
          data = lastPage.data
        }
        this.codes = data.data
        this.meta = data.meta
      } catch (err) {
        this.$root.showError('Could not load codes', err)
      } finally {
        this.isLoading = false
      }
    },
    async changeArchive (selector, archived) {
      this.isSaving = true
      try {
        const { data } = await this.axios.patch(this.integrationUrl + '/codes', { ...selector, archived })
        if (selector.values) this.rawValues = ''
        await this.loadCodes(this.meta.page)
        this.$root.showSuccess(`${data.data.count} code(s) ${archived ? 'archived' : 'unarchived'}.`)
      } catch (err) {
        this.$root.showError('Could not change code archive status', err)
      } finally {
        this.isSaving = false
      }
    },
    archiveAll () {
      const { free, expired } = this.meta.counts
      const count = free + expired
      const noun = count === 1 ? 'code' : 'codes'
      this.$buefy.dialog.confirm({
        title: 'Archive all unclaimed codes',
        message: `Archive ${count} unclaimed ${noun} for this integration?`,
        confirmText: 'Archive all',
        type: 'is-warning',
        onConfirm: () => this.changeArchive({ all_unclaimed: true }, true)
      })
    }
  },
  async mounted () {
    try {
      const { data } = await this.axios.get(this.integrationUrl)
      this.integration = data.data
      await this.loadCodes(1)
    } catch (err) {
      this.isLoading = false
      this.$root.showError('Could not load integration', err)
    }
  }
}
</script>

<style scoped>
.code-value {
  overflow-wrap: anywhere;
}
</style>
