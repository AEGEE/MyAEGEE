<template>
  <div class="tile is-ancestor">
    <div class="tile is-child">
      <form v-if="canManageSeasons" @submit.prevent="saveSeason()">
        <div class="field">
          <label class="label" for="season-year">Year <span class="has-text-danger">*</span></label>
          <div class="control">
            <input id="season-year" class="input" type="number" required :disabled="!!$route.params.year" v-model.number="season.year" />
          </div>
          <p class="help" v-if="$route.params.year">The year can't be changed, as events refer to the season by its year.</p>
          <p class="help is-danger" v-if="errors.year">{{ errors.year.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="season-name">Name <span class="has-text-danger">*</span></label>
          <div class="control">
            <input id="season-name" class="input" type="text" required v-model="season.name" />
          </div>
          <p class="help is-danger" v-if="errors.name">{{ errors.name.join(', ') }}</p>
        </div>

        <div class="content">
          <p>These dates open and close everything by themselves. You can change them at any time, for example to give late organisers more time.
            Without a first submission start only SUCT can submit Summer Universities. Applications need both a start and an end. Any other date you leave empty holds nothing back.</p>
        </div>

        <fieldset v-for="period in periods" v-bind:key="period.title" class="field">
          <legend class="subtitle">{{ period.title }}</legend>
          <p class="help">{{ period.help }}</p>
          <div class="field" v-for="(label, field) in period.fields" v-bind:key="field">
            <label class="label" :for="'season-' + field">{{ label }}</label>
            <div class="control">
              <input :id="'season-' + field" class="input" type="datetime-local" v-model="dates[field]" />
            </div>
            <p class="help is-danger" v-if="errors[field]">{{ errors[field].join(', ') }}</p>
          </div>
          <!-- The checks on the order of the dates are on the season, not on one field. -->
          <template v-for="order in period.orders">
            <p class="help is-danger" v-if="errors[order]" v-bind:key="order">{{ errors[order].join(', ') }}</p>
          </template>
        </fieldset>

        <timezone-notification />

        <b-loading :is-full-page="false" :active.sync="isLoading" />

        <div class="field">
          <div class="control">
            <input type="submit" value="Save season" :disabled="isSaving" class="button is-primary" />
          </div>
        </div>
      </form>
      <p v-else>You are not allowed to manage seasons.</p>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import TimezoneNotification from '../../components/notifications/TimezoneNotification'

// `orders` are the names of the service's checks on the order of the dates.
const PERIODS = [
  {
    title: 'First submission',
    help: 'Members can submit a Summer University, and organisers can edit what they submitted.',
    orders: ['firstSubmissionOrder'],
    fields: { first_submission_starts: 'First submission starts', first_submission_ends: 'First submission ends' }
  },
  {
    title: 'Second submission',
    help: 'Organisers can complete their Summer University once it has its first approval. Those who are late for it can still do their second submission afterwards, but cannot edit it any more.',
    orders: ['secondSubmissionOrder'],
    fields: { second_submission_starts: 'Second submission starts', second_submission_ends: 'Second submission ends' }
  },
  {
    title: 'Publication',
    help: 'Until these dates, what SUCT publishes is only prepared: others see it from then on.',
    orders: ['publicationOrder'],
    fields: { minimal_publication_starts: 'Minimal publication', full_publication_starts: 'Full publication' }
  },
  {
    title: 'Applications',
    help: 'For all the fully published Summer Universities, except those SUCT gave an application period of their own.',
    orders: ['applicationPeriodComplete', 'applicationPeriodOrder', 'applicationAfterPublication'],
    fields: { application_period_starts: 'Application period starts', application_period_ends: 'Application period ends' }
  }
]
const DATE_FIELDS = PERIODS.flatMap((period) => Object.keys(period.fields))

export default {
  name: 'SummerUniversitySeasonEdit',
  components: {
    TimezoneNotification
  },
  data () {
    return {
      // Set once the member left the page: what arrives after that is not shown.
      left: false,
      season: {
        year: null,
        name: ''
      },
      periods: PERIODS,
      dates: Object.fromEntries(DATE_FIELDS.map((field) => [field, ''])),
      errors: {},
      isLoading: false,
      isSaving: false
    }
  },
  computed: {
    canManageSeasons () {
      return this.permissions.some(permission => permission.combined === 'global:manage_seasons:summeruniversity')
    },
    ...mapGetters(['services', 'permissions'])
  },
  methods: {
    // Converts a timestamp to the browser's local time for a datetime-local input.
    formatForInput (value) {
      if (!value) {
        return ''
      }

      const date = new Date(value)
      const timezoneOffset = date.getTimezoneOffset() * 60000
      return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16)
    },
    saveSeason () {
      this.isSaving = true
      this.errors = {}

      const payload = { year: this.season.year, name: this.season.name }
      for (const field of DATE_FIELDS) {
        payload[field] = this.dates[field] ? new Date(this.dates[field]).toISOString() : null
      }

      const promise = this.$route.params.year
        ? this.axios.put(this.services['summeruniversity'] + '/seasons/' + this.$route.params.year, payload)
        : this.axios.post(this.services['summeruniversity'] + '/seasons', payload)

      promise.then(() => {
        this.isSaving = false
        this.$root.showSuccess('Season is saved.')
        return this.$router.push({ name: 'oms.summeruniversity.seasons' })
      }).catch((err) => {
        this.isSaving = false

        if (err.response && err.response.status === 422) {
          this.errors = err.response.data.errors || {}
          return this.$root.showError('Some of the season data is invalid.')
        }

        this.$root.showError('Could not save season', err)
      })
    }
  },
  mounted () {
    if (!this.canManageSeasons || !this.$route.params.year) {
      return // if creating a new season
    }

    this.isLoading = true
    this.axios.get(this.services['summeruniversity'] + '/seasons').then((response) => {
      const season = response.data.data.find((s) => s.year === Number(this.$route.params.year))
      if (!season) {
        this.isLoading = false
        this.$root.showError('Season is not found')
        return this.$router.push({ name: 'oms.summeruniversity.seasons' })
      }

      this.season = season
      for (const field of DATE_FIELDS) {
        this.dates[field] = this.formatForInput(season[field])
      }
      this.isLoading = false
    }).catch((err) => {
      if (this.left) return

      this.$root.showError('Could not fetch season', err)
      this.$router.push({ name: 'oms.summeruniversity.seasons' })
    })
  },
  beforeDestroy () {
    this.left = true
  }
}
</script>
