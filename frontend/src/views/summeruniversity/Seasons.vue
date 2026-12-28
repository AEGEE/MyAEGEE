<template>
  <div class="tile is-ancestor">
    <div class="tile is-parent is-vertical">
      <article class="tile is-child">
        <h4 class="title">Summer University seasons</h4>

        <div class="field" v-if="canManageSeasons">
          <div class="control">
            <router-link class="button is-primary" :to="{ name: 'oms.summeruniversity.seasons.create' }">Create season</router-link>
          </div>
        </div>

        <b-table :data="seasons" :loading="isLoading" narrowed>
          <b-table-column field="year" label="Year" v-slot="props">
            {{ props.row.year }}
          </b-table-column>

          <b-table-column field="name" label="Name" v-slot="props">
            {{ props.row.name }}
          </b-table-column>

          <b-table-column v-for="period in periods" v-bind:key="period.label" :label="period.label" v-slot="props">
            <span v-if="props.row[period.starts]">{{ props.row[period.starts] | datetime }}</span>
            <span v-else>-</span>
            {{ period.separator }}
            <span v-if="props.row[period.ends]">{{ props.row[period.ends] | datetime }}</span>
            <span v-else>-</span>
          </b-table-column>

          <b-table-column field="active" label="Active" v-slot="props">
            <span v-if="props.row.active" class="tag is-success">Active</span>
            <button v-else-if="canManageSeasons" @click="askSetActive(props.row)" class="button is-small is-info">Set active</button>
          </b-table-column>

          <b-table-column label="Edit" :visible="canManageSeasons" v-slot="props">
            <router-link :to="{ name: 'oms.summeruniversity.seasons.edit', params: { year: props.row.year } }" class="button is-small is-warning">Edit</router-link>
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

export default {
  name: 'SummerUniversitySeasons',
  data () {
    return {
      // Set once the member left the page: what arrives after that is not shown.
      left: false,
      seasons: [],
      periods: [
        { label: 'First submission', starts: 'first_submission_starts', separator: 'to', ends: 'first_submission_ends' },
        { label: 'Second submission', starts: 'second_submission_starts', separator: 'to', ends: 'second_submission_ends' },
        { label: 'Publication (minimal, full)', starts: 'minimal_publication_starts', separator: 'and', ends: 'full_publication_starts' },
        { label: 'Application period', starts: 'application_period_starts', separator: 'to', ends: 'application_period_ends' }
      ],
      isLoading: false
    }
  },
  computed: {
    canManageSeasons () {
      return this.permissions.some(permission => permission.combined === 'global:manage_seasons:summeruniversity')
    },
    ...mapGetters(['services', 'permissions'])
  },
  methods: {
    askSetActive (season) {
      this.$buefy.dialog.confirm({
        title: 'Set the active season',
        message: 'Are you sure you want to make this season the active one? New events will be created in this season, and its dates decide when members can submit them.',
        confirmText: 'Set active',
        type: 'is-info',
        hasIcon: true,
        onConfirm: () => this.setActive(season)
      })
    },
    setActive (season) {
      this.axios.put(this.services['summeruniversity'] + '/seasons/' + season.year + '/active').then(() => {
        this.$root.showSuccess('The active season is changed.')
        for (const other of this.seasons) {
          other.active = other.year === season.year
        }
      }).catch((err) => this.$root.showError('Could not set the active season', err))
    },
    fetchData () {
      this.isLoading = true

      this.axios.get(this.services['summeruniversity'] + '/seasons').then((response) => {
        this.seasons = response.data.data
        this.isLoading = false
      }).catch((err) => {
        if (this.left) return

        this.isLoading = false
        this.$root.showError('Could not fetch seasons', err)
      })
    }
  },
  mounted () {
    this.fetchData()
  },
  beforeDestroy () {
    this.left = true
  }
}
</script>
