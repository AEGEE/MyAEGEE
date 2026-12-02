<template>
  <div class="tile is-ancestor ">
    <div class="tile is-child">
      <h1 class="title" id="add-codes-title">Add codes for {{ integration.name }}</h1>

      <form class="is-relative" @submit.prevent="addCodes()" aria-labelledby="add-codes-title" :aria-busy="isLoading">
        <div class="field">
          <label class="label" for="add-codes-codes">Please enter each code on a separate line, without any spaces or tabs.</label>
          <div class="control">
            <textarea class="textarea" id="add-codes-codes" placeholder="e.g. Hello world" rows="20" required v-model="codesRaw" />
          </div>
        </div>

        <div class="field">
          <label class="label" for="add-codes-expiry">Expiry date and time (optional)</label>
          <div class="control">
            <input
              id="add-codes-expiry"
              class="input"
              type="datetime-local"
              step="1"
              v-model="expiry"
              aria-describedby="add-codes-time-zone"
              max="9999-12-31T23:59" />
          </div>
          <p id="add-codes-time-zone" class="help">Time zone: {{ timeZone }}. Leave blank for codes that never expire.</p>
        </div>

        <b-loading :is-full-page="false" :active.sync="isLoading" />

        <div class="field">
          <div class="control">
            <input type="submit" value="Add codes to integration" :disabled="isLoading || isSaving" class="button is-primary is-fullwidth" />
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import { localExpiryToUTC, timeZone } from './code-dates'

export default {
  name: 'AddCodesToIntegration',
  data () {
    return {
      integration: {
        id: null,
        name: 'integration that is loading'
      },
      codesRaw: '',
      expiry: '',
      timeZone,
      isLoading: false,
      isSaving: false
    }
  },
  computed: {
    ...mapGetters(['services']),
    codes () {
      return this.codesRaw
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0)
    }
  },
  methods: {
    addCodes () {
      if (!this.codes.length) {
        return this.$root.showError('Please add at least 1 not empty code.')
      }

      const expiresAt = this.expiry ? localExpiryToUTC(this.expiry) : null
      if (this.expiry && !expiresAt) {
        return this.$root.showError('Choose an expiry date and time that exists in your time zone.')
      }

      this.isSaving = true

      const body = expiresAt ? { codes: this.codes, expires_at: expiresAt } : this.codes
      this.axios.post(this.services['discounts'] + '/integrations/' + this.integration.id + '/codes', body).then(() => {
        this.isSaving = false

        this.$root.showSuccess('Codes are added.')

        return this.$router.push({ name: 'oms.discounts.list' })
      }).catch((err) => {
        this.isSaving = false
        this.$root.showError('Could not add codes', err)
      })
    }
  },
  mounted () {
    this.isLoading = true
    this.axios.get(this.services['discounts'] + '/integrations/' + this.$route.params.id).then((response) => {
      this.integration = response.data.data
      this.isLoading = false
    }).catch((err) => {
      if (err.response && err.response.status === 404) {
        this.$root.showError('Integration is not found')
      } else {
        this.$root.showError('Some error happened', err)
      }

      this.$router.push({ name: 'oms.discounts.list' })
    })
  }
}
</script>
