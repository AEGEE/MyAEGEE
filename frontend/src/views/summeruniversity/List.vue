<template>
  <div class="tile is-ancestor">
    <div class="tile is-parent is-vertical">
      <article class="tile is-child">
        <h4 class="title">List of Summer Universities</h4>
        <div class="notification is-info">
          <div class="content">
            <p>On this page you will find the list of all Summer Universities that are most probably going to happen this summer. There are some however which are not open yet to applications,
              these SUs will open soon, once they have all information ready. In case you cannot find a SU anymore, it means they sadly had to cancel organising it.</p>
            <p>To apply to a Summer University you will need to be a member of a local and login on MyAEGEE. You will be able to apply only to <strong>ONE</strong> SU at the same time.</p>
            <p>We hope you will apply to an amazing adventure this summer!</p>
          </div>
        </div>
        <div class="field">
          <label class="label" for="su-search">Search by name or description</label>
          <div class="field has-addons">
            <div class="control is-expanded">
              <input id="su-search" class="input" type="text" v-model="query" placeholder="Search by name or description" @input="refetch()" />
            </div>
            <div class="control">
              <button type="button" class="button is-info" @click="toggleDisplayPast()">
                {{ this.displayPast ? 'Display only future events' : 'Display past events' }}
              </button>
            </div>
          </div>
        </div>

        <div class="field">
          <label class="label" for="su-season">Select year</label>
          <div class="control">
            <div class="select">
              <select id="su-season" v-model="season" @change="refetch()">
                <option v-for="item in seasons" :key="item.year" :value="item.year">{{ item.year }}</option>
              </select>
            </div>
          </div>
        </div>

        <div class="field">
          <label class="label">Event types</label>
          <label v-for="(value, index) in eventTypes" v-bind:key="index">
            <input class="checkbox" type="checkbox" v-model="value.enabled" @change="refetch()" />
            {{ value.name }}
          </label>
        </div>

        <div class="field">
          <label class="label">Application status</label>
          <label v-for="(value, index) in applicationStatuses" v-bind:key="index">
            <input class="checkbox" type="checkbox" v-model="value.enabled" @change="refetch()" />
            {{ value.name }}
          </label>
        </div>

        <div class="field">
          <div class="control">
            <b-switch v-model="displayListView" :rounded="true">Display classic list view</b-switch>
          </div>
        </div>

        <div class="field" v-if="can.createEvent && (can.manage || submissionIsOpen)">
          <div class="control">
            <router-link class="button is-primary" :to="{ name: 'oms.summeruniversity.create' }">Create event</router-link>
          </div>
        </div>

        <!-- Classic list view -->
        <template v-if="displayListView">
          <article class="card" v-for="event in events" v-bind:key="event.id" :aria-labelledby="'su-title-' + event.id">
            <div class="card-content">
              <div class="media">
                <div class="media-left">
                  <figure class="image is-96x96">
                    <img v-if="!event.image" src="/images/logo.png" alt="">
                    <img v-if="event.image" :src="services['summeruniversity-static'] + '/headimages/' + event.image" :alt="event.name">
                  </figure>
                </div>
                <div class="media-content">
                  <router-link :to="{ name: 'oms.summeruniversity.view', params: { id: event.url || event.id } }">
                    <p class="title is-4" :id="'su-title-' + event.id">{{ event.name }}</p>
                  </router-link>
                </div>
              </div>

              <div class="content">
                <span v-if="event.application_status === 'open'" class="has-text-success has-text-weight-bold">Applications are open!</span>
                <span v-html="$options.filters.markdown(event.description)" />
                <ul>
                  <li><strong>Type:</strong> {{ eventTypesNames[event.type] }} </li>
                  <li><strong>From:</strong> {{ event.starts | date }} </li>
                  <li><strong>To:</strong> {{ event.ends | date }} </li>
                  <li v-if="event.application_status === 'open' && event.open_call !== true"><strong>Application deadline: </strong>
                    <span>{{ event.application_ends | datetime }}</span>
                  </li>
                  <li v-if="event.open_call === true"><strong>Spots available:</strong> {{ event.available_spots }} </li>
                  <li>
                    <strong>Organising bodies: </strong>
                    <router-link
                      v-for="(body, index) in event.organizing_bodies"
                      v-bind:key="index"
                      :to="{ name: 'oms.bodies.view', params: { id: body.body_id } }">
                      {{ body.body_name }}
                    </router-link>
                  </li>
                </ul>

                <div class="field is-grouped">
                  <p class="control">
                    <router-link
                      :to="{ name: 'oms.summeruniversity.view', params: { id: event.url || event.id } }"
                      class="button">Go to event page</router-link>
                  </p>
                  <p class="control" v-if="can.apply && event.application_status === 'open' && event.published === 'full'">
                    <router-link
                      :to="{ name: 'oms.summeruniversity.apply', params: { id: event.url || event.id, application_id: 'me' } }"
                      class="button is-primary">
                      Apply
                    </router-link>
                  </p>
                </div>
              </div>
            </div>
          </article>
        </template>

        <!-- Card grid view -->
        <template v-else>
          <div class="columns is-multiline">
            <div class="column is-one-quarter" v-for="event in events" v-bind:key="event.id">
              <article class="card" :aria-labelledby="'su-title-' + event.id">
                <div class="card-content">
                  <figure class="image is-square">
                    <img v-if="!event.image" src="/images/logo.png" alt="">
                    <img v-if="event.image" :src="services['summeruniversity-static'] + '/headimages/' + event.image" :alt="event.name" style="object-fit: contain; margin: auto">
                  </figure>

                  <div class="content" style="padding-top: 1rem">
                    <ul style="list-style-type: none; padding: 0; margin: 0">
                      <li>
                        <span class="title is-4" :id="'su-title-' + event.id">{{ event.name }}</span>
                      </li>
                      <li style="display: flex; justify-content: space-between; gap: 0.5rem; align-items: flex-start; flex-wrap: wrap;">
                        <span class="tag is-event-type" :style="{ '--event-type-color': colors[event.type] }">
                          {{ eventTypesNames[event.type] }}
                        </span>
                        <span v-if="event.open_call === true" class="tag is-info">Open call</span>
                        <span v-else-if="event.application_status === 'open'" class="tag is-success">Applications open</span>
                        <span v-else class="tag is-light">Applications closed</span>
                      </li>
                    </ul>

                    <table>
                      <tr>
                        <td><span class="subtitle is-4"><font-awesome-icon :icon="['fa', 'calendar']" /></span></td>
                        <td>
                          <span>{{ event.starts | date }} - {{ event.ends | date }}</span>
                        </td>
                      </tr>
                      <tr>
                        <td><span class="subtitle is-4"><font-awesome-icon :icon="['fa', 'clock']" /></span></td>
                        <td>
                          <span v-if="event.open_call === true">Spots available: {{ event.available_spots }}</span>
                          <span v-else-if="event.application_status === 'open' && event.application_ends">Apply before {{ event.application_ends | datetime }}</span>
                          <span v-else>Applications are closed</span>
                        </td>
                      </tr>
                      <tr>
                        <td><span class="subtitle is-4"><font-awesome-icon :icon="['fa', 'users']" /></span></td>
                        <td>
                          <ul style="list-style-type: none; padding: 0; margin: 0">
                            <li v-for="(body, index) in event.organizing_bodies" v-bind:key="index">
                              <router-link
                                :to="{ name: 'oms.bodies.view', params: { id: body.body_id } }">
                                {{ body.body_name }}
                              </router-link>
                            </li>
                          </ul>
                        </td>
                      </tr>
                    </table>

                    <div class="field is-grouped">
                      <p class="control">
                        <router-link
                          :to="{ name: 'oms.summeruniversity.view', params: { id: event.url || event.id } }"
                          class="button">Go to event page</router-link>
                      </p>
                      <p class="control" v-if="can.apply && event.application_status === 'open' && event.published === 'full'">
                        <router-link
                          :to="{ name: 'oms.summeruniversity.apply', params: { id: event.url || event.id, application_id: 'me' } }"
                          class="button is-primary">
                          Apply
                        </router-link>
                      </p>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </template>

        <div class="card" v-show="events.length === 0 && !isLoadingSomething">
          <div class="card-content">
            <div class="media">
              <div class="media-content">
                <p class="title has-text-centered">No events found.</p>
              </div>
            </div>
          </div>
        </div>

        <div class="field">
          <button
            class="button is-primary is-fullwidth"
            :class="{ 'is-loading': isLoadingSomething }"
            :disabled="isLoadingSomething"
            v-show="canLoadMore"
            @click="fetchData()">Load more events</button>
        </div>
      </article>
    </div>
  </div>
</template>

<script>
import moment from 'moment'
import { mapGetters } from 'vuex'
import constants from '../../constants'
import { SUMMERUNIVERSITY_TYPE_COLORS } from '../../event-colors'

export default {
  name: 'EventsList',
  data () {
    const eventTypes = Object.entries(constants.SUMMERUNIVERSITY_TYPES_NAMES).map(([value, name]) => ({
      value,
      name,
      enabled: false
    }))

    const applicationStatuses = Object.entries(constants.SUMMERUNIVERSITY_APPLICATION_STATUS_NAMES).map(([value, name]) => ({
      value,
      name,
      enabled: false
    }))

    return {
      events: [],
      eventTypes,
      eventTypesNames: constants.SUMMERUNIVERSITY_TYPES_NAMES,
      applicationStatuses,
      season: null,
      seasons: [],
      isLoading: {
        events: false,
        permissions: false
      },
      query: '',
      limit: 30,
      offset: 0,
      displayPast: false,
      displayListView: false,
      colors: SUMMERUNIVERSITY_TYPE_COLORS,
      canLoadMore: true,
      source: null,
      // Set once the member left the page: what arrives after that is not shown.
      left: false,
      can: {
        createEvent: false,
        manage: false,
        apply: false
      }
    }
  },
  computed: {
    queryObject () {
      const queryObj = {
        limit: this.limit,
        offset: this.offset,
        type: this.eventTypes.filter(type => type.enabled).map(type => type.value),
        application_status: this.applicationStatuses.filter(type => type.enabled).map(type => type.value),
        season: this.season
      }

      if (!this.displayPast) queryObj.starts = moment().format('YYYY-MM-DD')

      if (this.query) queryObj.search = this.query
      return queryObj
    },
    scope () {
      if (this.$route.name === 'oms.summeruniversity.list.all') return 'all'
      if (this.$route.name === 'oms.summeruniversity.list.participating') return 'participating'
      if (this.$route.name === 'oms.summeruniversity.list.organizing') return 'organizing'

      // The route can change before this view is destroyed.
      return null
    },
    // Whether members can submit a new SU now, which the dates of the active season decide.
    submissionIsOpen () {
      return this.seasons.some((item) => item.active && item.submission_open)
    },
    isLoadingSomething () {
      return this.isLoading.permissions || this.isLoading.events
    },
    ...mapGetters({
      services: 'services',
      loginUser: 'user'
    })
  },
  methods: {
    toggleDisplayPast () {
      this.displayPast = !this.displayPast
      this.refetch()
    },
    refetch () {
      this.events = []
      this.offset = 0
      this.canLoadMore = true
      this.fetchData()
    },
    fetchData () {
      // The list asked for, also when the answer arrives on another route.
      const scope = this.scope
      if (!scope) return
      this.isLoading.events = true
      if (this.source) this.source.cancel()
      this.source = this.axios.CancelToken.source()

      const urls = {
        all: this.services['summeruniversity'],
        organizing: this.services['summeruniversity'] + '/mine/organizing',
        participating: this.services['summeruniversity'] + '/mine/participating'
      }

      this.axios.get(urls[scope], { params: this.queryObject, cancelToken: this.source.token }).then((response) => {
        this.events = this.events.concat(response.data.data)
        this.offset += this.limit
        this.canLoadMore = scope === 'all' && response.data.data.length === this.limit

        this.isLoading.events = false
      }).catch((err) => {
        // A request given up for a newer one: that one is still loading.
        if (this.axios.isCancel(err)) {
          return
        }

        this.isLoading.events = false
        this.$root.showError('Could not fetch events list', err)
      })
    },
    fetchPermissions () {
      if (!this.loginUser) {
        return
      }

      this.isLoading.permissions = true

      this.axios.get(this.services['core'] + '/my_permissions').then((response) => {
        this.can.createEvent = response.data.data.some(permission => permission.combined === 'global:create:summeruniversity')
        this.can.manage = response.data.data.some(permission => permission.combined.startsWith('global:manage_summeruniversity:'))
        this.can.apply = response.data.data.some(permission => permission.combined === 'global:apply:summeruniversity')

        this.isLoading.permissions = false
      }).catch((err) => {
        this.isLoading.permissions = false

        if (this.left) return
        this.$root.showWarning('Could not fetch permissions', err)
      })
    }
  },
  watch: {
    '$route.name': function () {
      this.refetch()
    }
  },
  mounted () {
    // Showing the active season by default.
    this.axios.get(this.services['summeruniversity'] + '/seasons').then((response) => {
      this.seasons = response.data.data
      const active = this.seasons.find((item) => item.active)
      this.season = active ? active.year : null
    }).catch((err) => {
      if (this.left) return
      this.$root.showError('Could not fetch seasons', err)
    }).finally(() => {
      if (!this.left) this.refetch()
    })
    this.fetchPermissions()
  },
  beforeDestroy () {
    // The member left: the list isn't asked for any more, and nothing still on its way is shown.
    this.left = true
    if (this.source) this.source.cancel()
  }
}
</script>
