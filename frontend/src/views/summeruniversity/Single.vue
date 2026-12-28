<template>
  <div class="tile is-ancestor">
    <div class="tile is-vertical is-3">
      <div class="tile is-parent is-vertical">
        <article class="tile is-child is-primary">
          <figure class="image">
            <img v-if="!event.image" src="/images/logo.png" alt="" />
            <img
              v-if="event.image"
              :src="services['summeruniversity-static'] + '/headimages/' + event.image"
              :alt="event.name"
            />
          </figure>
        </article>
      </div>
      <div class="tile is-parent">
        <article class="tile is-child is-info">
          <div class="field is-grouped">
            <a :href="`mailto:${event.email}`" class="button is-fullwidth">
              <span>Mail organisers</span>
              <span class="icon"><font-awesome-icon icon="envelope" /></span>
            </a>
          </div>

          <div class="field is-grouped" v-if="can.list_applications">
            <router-link
              :to="{
                name: 'oms.summeruniversity.participants',
                params: { id: event.url || event.id },
              }"
              class="button is-fullwidth"
            >
              <span>View applications</span>
              <span class="icon"><font-awesome-icon icon="users" /></span>
            </router-link>
          </div>

          <div class="field is-grouped" v-if="can.apply && !activeEventApplicationBan">
            <router-link
              :to="{
                name: 'oms.summeruniversity.apply',
                params: { id: event.url || event.id, application_id: 'me' },
              }"
              class="button is-primary is-fullwidth"
            >
              <span>Apply</span>
              <span class="icon"><font-awesome-icon icon="plus" /></span>
            </router-link>
          </div>

          <div class="field is-grouped" v-if="can.see_own_application">
            <router-link
              :to="{
                name: 'oms.summeruniversity.apply',
                params: { id: event.url || event.id, application_id: 'me' },
              }"
              class="button is-fullwidth"
            >
              <span>Manage application</span>
              <span class="icon"><font-awesome-icon icon="file-lines" /></span>
            </router-link>
          </div>

          <!-- For SUCT & LOs: open Open Call period -->
          <div
            class="field is-grouped"
            v-if="
              can.edit_summeruniversity_open_call
                && event.current_publication === 'full'
                && !hasStarted
                && event.open_call !== true
                && event.available_spots !== 0
            "
          >
            <button type="button" class="button is-fullwidth is-warning" @click="askStartOpenCall()">
              <span>Start open call</span>
              <span class="icon"><font-awesome-icon icon="play" /></span>
            </button>
          </div>

          <!-- For SUCT & LOs: close Open Call period -->
          <div
            class="field is-grouped"
            v-if="can.edit_summeruniversity_open_call && event.open_call === true"
          >
            <button type="button" class="button is-fullwidth is-danger" @click="askCloseOpenCall()">
              <span>Close open call</span>
              <span class="icon"><font-awesome-icon icon="stop" /></span>
            </button>
          </div>

          <div class="field is-grouped" v-if="can.edit_summeruniversity">
            <button type="button" class="button is-fullwidth is-primary" @click="openPictureModal()">
              <span>Change picture</span>
              <span class="icon"><font-awesome-icon icon="camera" /></span>
            </button>
          </div>

          <div class="field is-grouped" v-if="can.edit_summeruniversity">
            <!-- TODO: fix this, this is a hack because of covid submissions -->
            <!-- v-if="can.approve_summeruniversity[event.type] || event.status === 'first draft' || event.status === 'first submission'" -->
            <router-link
              :to="{ name: 'oms.summeruniversity.edit', params: { id: event.url || event.id } }"
              class="button is-fullwidth is-warning"
            >
              <span>Edit event</span>
              <span class="icon"><font-awesome-icon icon="edit" /></span>
            </router-link>
            <!-- <router-link v-else :to="{ name: 'oms.summeruniversity.edit_second', params: { id: event.url || event.id } }" class="button is-fullwidth is-warning">
              <span>Edit event</span>
              <span class="icon"><font-awesome-icon icon="edit" /></span>
            </router-link> -->
          </div>

          <!-- For SUCT: submit first draft (first draft -> first submission) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.first_submission && event.status === 'first draft'"
          >
            <button type="button" class="button is-fullwidth is-warning" @click="askChangeStatus('first submission')">
              <span>Submit first draft</span>
              <span class="icon"><font-awesome-icon icon="paper-plane" /></span>
            </button>
          </div>

          <!-- For SUCT: submit second draft (second draft -> second submission) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.second_submission && event.status === 'second draft'"
          >
            <button type="button" class="button is-fullwidth is-warning" @click="askChangeStatus('second submission')">
              <span>Submit second draft</span>
              <span class="icon"><font-awesome-icon icon="paper-plane" /></span>
            </button>
          </div>

          <!-- For SUCT & LOs: submit first approval (first approval -> second submission) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.second_submission && event.status === 'first approval'"
          >
            <button type="button" class="button is-fullwidth is-warning" @click="askChangeStatus('second submission')">
              <span>Submit event for second approval</span>
              <span class="icon"><font-awesome-icon icon="paper-plane" /></span>
            </button>
          </div>

          <!-- For SUCT: approve first submission (first submission -> first approval) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.first_approval && event.status === 'first submission'"
          >
            <button type="button" class="button is-fullwidth is-primary" @click="askChangeStatus('first approval')">
              <span>Approve first submission</span>
              <span class="icon"><font-awesome-icon icon="check" /></span>
            </button>
          </div>

          <!-- For SUCT: approve second submission (second submission -> second approval) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.second_approval && event.status === 'second submission'"
          >
            <button type="button" class="button is-fullwidth is-primary" @click="askChangeStatus('second approval')">
              <span>Approve second submission</span>
              <span class="icon"><font-awesome-icon icon="check" /></span>
            </button>
          </div>

          <!-- For SUCT: reject first submission (first submission -> first draft) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.first_draft && event.status === 'first submission'"
          >
            <button type="button" class="button is-fullwidth is-danger" @click="askChangeStatus('first draft')">
              <span>Reject first submission</span>
              <span class="icon"><font-awesome-icon icon="rotate-left" /></span>
            </button>
          </div>

          <!-- For SUCT: reject second submission (second submission -> second draft) -->
          <div
            class="field is-grouped"
            v-if="can.change_status.second_draft && event.status === 'second submission'"
          >
            <button type="button" class="button is-fullwidth is-danger" @click="askChangeStatus('second draft')">
              <span>Reject second submission</span>
              <span class="icon"><font-awesome-icon icon="rotate-left" /></span>
            </button>
          </div>

          <!-- For SUCT: publish minimal event -->
          <div
            class="field is-grouped"
            v-if="can.manage_summeruniversity[event.type] && event.published === 'none'"
          >
            <button type="button" class="button is-fullwidth is-info" @click="askChangePublication('minimal')">
              <span>Publish minimal event</span>
              <span class="icon"><font-awesome-icon icon="eye" /></span>
            </button>
          </div>

          <!-- For SUCT: publish full event -->
          <div
            class="field is-grouped"
            v-if="can.manage_summeruniversity[event.type] && event.published === 'minimal'"
          >
            <button type="button" class="button is-fullwidth is-info" @click="askChangePublication('full')">
              <span>Publish full event</span>
              <span class="icon"><font-awesome-icon icon="eye" /></span>
            </button>
          </div>

          <!-- For SUCT: unpublish event -->
          <div
            class="field is-grouped"
            v-if="can.manage_summeruniversity[event.type] && event.published !== 'none'"
          >
            <button type="button" class="button is-fullwidth is-danger" @click="askChangePublication('none')">
              <span>Unpublish event</span>
              <span class="icon"><font-awesome-icon icon="eye-slash" /></span>
            </button>
          </div>

          <div class="field is-grouped" v-if="can.delete_summeruniversity">
            <button type="button" class="button is-fullwidth is-danger" @click="askDeleteEvent()">
              <span>Delete event</span>
              <span class="icon"><font-awesome-icon icon="times" /></span>
            </button>
          </div>
        </article>
      </div>
    </div>
    <div class="tile is-vertical is-parent">
      <article class="tile is-child">
        <div class="content">
          <p class="title" role="heading" aria-level="1">{{ event.name }}</p>

          <div class="notification is-warning" v-if="activeEventApplicationBan">
            You are temporarily banned from submitting new event applications until {{ loginUser.event_application_ban.ban_until | datetime }}.
            Existing applications can still be managed.
          </div>

          <div class="content">
            <table class="table is-narrow">
              <tbody>
                <tr>
                  <th>Event name</th>
                  <td>{{ event.name }}</td>
                </tr>
                <tr>
                  <th>Description</th>
                  <td>
                    <div class="content" v-html="$options.filters.markdown(event.description)" />
                  </td>
                </tr>
                <tr>
                  <th>Event type</th>
                  <td>{{ eventTypes[event.type] }}</td>
                </tr>
                <tr>
                  <th>Theme category</th>
                  <td>{{ themeCategories[event.theme_category] }}</td>
                </tr>
                <tr>
                  <th>Theme</th>
                  <td>{{ event.theme }}</td>
                </tr>
                <tr>
                  <th>Max. participants</th>
                  <td>{{ event.max_participants }}</td>
                </tr>
                <tr>
                  <th>Application status</th>
                  <td>{{ event.application_status | capitalize }}</td>
                </tr>
                <tr v-if="event.application_starts && event.open_call !== true">
                  <th>Application period starts <timezone-tooltip /></th>
                  <td>{{ event.application_starts | datetime }}</td>
                </tr>
                <tr v-if="event.application_ends && event.open_call !== true">
                  <th>Application period ends <timezone-tooltip /></th>
                  <td>{{ event.application_ends | datetime }}</td>
                </tr>
                <tr v-if="event.open_call === true">
                  <th>Spots available</th>
                  <td>{{ event.available_spots }}</td>
                </tr>
                <tr>
                  <th>Starts <timezone-tooltip /></th>
                  <td>{{ event.starts | datetime }}</td>
                </tr>
                <tr>
                  <th>Starts in</th>
                  <td v-if="startLocation">{{ startLocation }}</td>
                  <td v-if="!startLocation"><i>Not specified</i></td>
                </tr>
                <tr>
                  <th>Ends <timezone-tooltip /></th>
                  <td>{{ event.ends | datetime }}</td>
                </tr>
                <tr>
                  <th>Ends in</th>
                  <td v-if="endLocation">{{ endLocation }}</td>
                  <td v-if="!endLocation"><i>Not specified</i></td>
                </tr>
                <tr>
                  <th>Fee</th>
                  <td v-if="event.fee">€{{ event.fee }}</td>
                  <td v-if="!event.fee"><i>Free</i></td>
                </tr>
                <tr v-if="event.optional_fee">
                  <th>Optional fee</th>
                  <td>€{{ event.optional_fee }}</td>
                </tr>
                <tr v-if="event.optional_programme">
                  <th>Optional programme</th>
                  <td>{{ event.optional_programme }}</td>
                </tr>
                <tr>
                  <th>Accommodation type</th>
                  <td>{{ event.accommodation_type }}</td>
                </tr>
                <tr v-if="event.pax_description">
                  <th>Ideal participant</th>
                  <td>{{ event.pax_description }}</td>
                </tr>
                <tr v-if="event.pax_confirmation">
                  <th>Participant confirmation needed</th>
                  <td>{{ paxConfirmations[event.pax_confirmation] }}</td>
                </tr>
                <tr v-if="event.activities_list">
                  <th>List of activities</th>
                  <td>{{ event.activities_list }}</td>
                </tr>
                <tr v-if="event.special_equipment">
                  <th>Special equipment needed</th>
                  <td>{{ event.special_equipment }}</td>
                </tr>
                <tr v-if="event.course_level">
                  <th>Course level</th>
                  <td>{{ event.course_level | capitalize }}</td>
                </tr>
                <tr v-if="event.courses">
                  <th>Courses</th>
                  <td>{{ event.courses }}</td>
                </tr>
                <tr v-if="event.trainers">
                  <th>Trainers</th>
                  <td>{{ event.trainers }}</td>
                </tr>
                <tr v-if="event.university_support">
                  <th>Has university support?</th>
                  <td>{{ event.university_support | beautify }}</td>
                </tr>
                <tr v-if="event.cancellation_rules">
                  <th>Payment and cancellation rules</th>
                  <td>{{ event.cancellation_rules }}</td>
                </tr>
                <tr v-if="event.additional_regulation">
                  <th>SU specific regulations</th>
                  <td>{{ event.additional_regulation }}</td>
                </tr>
                <tr v-if="can.approve_summeruniversity[event.type]">
                  <th>Status</th>
                  <td>{{ event.status | capitalize }}</td>
                </tr>
                <tr v-if="can.manage_summeruniversity[event.type]">
                  <th>Publication status</th>
                  <td>{{ event.published | capitalize }}</td>
                </tr>
                <tr v-if="isHeldBack">
                  <th>What others see now</th>
                  <td>{{ event.current_publication | capitalize }}</td>
                </tr>
                <tr>
                  <th>Organising bodies</th>
                  <td>
                    <ul>
                      <li v-for="body in event.organizing_bodies" v-bind:key="body._id">
                        <router-link
                          class="tag"
                          :to="{ name: 'oms.bodies.view', params: { id: body.body_id } }"
                        >
                          {{ body.body_name }}
                        </router-link>
                      </li>
                    </ul>
                  </td>
                </tr>
                <tr v-if="event.website">
                  <th>Website</th>
                  <td>
                    <a :href="event.website | safeUrl" target="_blank" rel="noopener noreferrer">{{
                      event.website
                    }}</a>
                  </td>
                </tr>
                <tr v-if="event.social_media">
                  <th>Social media</th>
                  <td>
                    <ul>
                      <li v-for="social_medium in event.social_media" v-bind:key="social_medium">
                        <a
                          :href="social_medium.description | safeUrl"
                          target="_blank"
                          rel="noopener noreferrer"
                        >{{ social_medium.description }}</a
                        >
                      </li>
                    </ul>
                  </td>
                </tr>
              </tbody>
            </table>

            <table class="table is-narrow" v-if="event.budget || event.programme_suct">
              <tbody>
                <tr>
                  <th>Budget link</th>
                  <td>
                    <a
                      v-if="event.budget"
                      :href="event.budget | safeUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                    >{{ event.budget }}</a
                    >
                  </td>
                </tr>
                <tr>
                  <th>Programme link</th>
                  <td>
                    <a
                      v-if="event.programme_suct"
                      :href="event.programme_suct | safeUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                    >{{ event.programme_suct }}</a
                    >
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="notification is-info" v-if="event.published === 'none'">
            <p>
              <strong
              >This event is visible to SUCT and organisers only because it's not published
                yet.</strong
              >
            </p>
            <p>Once the event will be published, others would be able to access it.</p>
          </div>

          <div class="notification is-info" v-if="isHeldBack">
            <p><strong>SUCT has prepared the publication of this event, but others do not see all of it yet.</strong></p>
            <p v-if="basicInformationDate">The basic information is shown from {{ basicInformationDate | datetime }} (your local time).</p>
            <p v-if="allInformationDate">All the information is shown from {{ allInformationDate | datetime }} (your local time).</p>
          </div>

          <div class="notification is-warning" v-if="isLocked">
            <p v-if="event.status === 'first approval'">
              <strong>Your event has its first approval. You cannot edit it until the second submission starts.</strong>
              <span v-if="season && season.second_submission_starts">That is on {{ season.second_submission_starts | datetime }} (your local time).</span>
            </p>
            <p v-else-if="event.status === 'first submission'">
              <strong>The first submission has ended, so you cannot edit this event now.</strong>
              You can again in the second submission, if your event gets its first approval.
            </p>
            <p v-else><strong>The submission has ended, so you cannot edit this event any more.</strong></p>
            <p>If something has to change now, please contact <a href="mailto:suct@aegee.eu">SUCT</a>.</p>
          </div>

          <div
            class="tile"
            style="position: relative; height: 400px"
            role="region"
            aria-label="Map"
            v-if="this.event.locations.length > 0"
          >
            <MglMap
              id="map"
              :mapboxGl="mapboxgl"
              :accessToken="accessToken"
              :mapStyle="map.style"
              :zoom="map.zoom"
              :scrollZoom="false"
              @load="onMapLoaded"
              :center="map.center"
            >
              <MglNavigationControl position="top-right" />
              <MglMarker
                v-for="(location, index) in event.locations"
                v-bind:key="index"
                :coordinates="location.position"
                color="red"
              >
                <MglPopup>
                  <div class="mapbox-popup-custom">
                    <strong>{{ location.name }}</strong
                    ><br />
                    {{ location.description }}
                  </div>
                </MglPopup>
              </MglMarker>
            </MglMap>
          </div>
        </div>
      </article>
    </div>

    <b-loading is-full-page="false" :active.sync="isLoading" />
  </div>
</template>

<script>
import escapeHtml from 'src/methods/escape-html'
import { mapGetters } from 'vuex'
import 'mapbox-gl/dist/mapbox-gl.css'
import mapboxgl from 'mapbox-gl'
import { MglMap, MglMarker, MglPopup, MglNavigationControl } from 'vue-mapbox'
import constants from '../../constants'
import credentials from '../../credentials'
import TimezoneTooltip from '../../components/tooltips/TimezoneTooltip'
import PictureModal from './PictureModal.vue'

export default {
  components: {
    MglMap,
    MglMarker,
    MglPopup,
    MglNavigationControl,
    TimezoneTooltip
  },
  name: 'SingleEvent',
  data () {
    return {
      // Set once the member left the page: what arrives after that is not shown.
      left: false,
      event: {
        name: '',
        description: '',
        id: null,
        url: null,
        organizers: [],
        organizing_bodies: [],
        locations: [],
        starts: null,
        ends: null,
        application_status: 'closed',
        application_ends: null,
        image: null,
        optional_fee: null,
        optional_programme: null,
        accommodation_type: ''
      },
      eventTypes: constants.SUMMERUNIVERSITY_TYPES_NAMES,
      themeCategories: constants.SUMMERUNIVERSITY_THEMES_NAMES,
      paxConfirmations: constants.SUMMERUNIVERSITY_PAX_CONFIRMATIONS,
      accessToken: '',
      map: {
        actions: null,
        style: credentials.MAPS_API_TOKEN,
        center: { lat: 50.8503396, lng: 4.3517103 },
        zoom: 3
      },
      isLoading: false,
      // The season of the event, once it is needed for its dates.
      season: null,
      can: {
        edit_summeruniversity: false,
        approve_summeruniversity: {
          pilot: false,
          regular: false
        },
        manage_summeruniversity: {
          pilot: false,
          regular: false
        },
        list_applications: false,
        apply: false,
        change_status: {
          first_draft: false,
          first_submission: false,
          first_approval: false,
          second_draft: false,
          second_submission: false,
          second_approval: false
        }
      }
    }
  },
  methods: {
    openPictureModal () {
      this.$buefy.modal.open({
        component: PictureModal,
        hasModalCard: true,
        ariaLabel: 'Change picture',
        props: {
          event: this.event,
          services: this.services,
          showError: this.$root.showError,
          showSuccess: this.$root.showSuccess,
          router: this.$router
        }
      })
    },
    askDeleteEvent () {
      this.$buefy.dialog.confirm({
        title: 'Deleting an event',
        message: 'Are you sure you want to <b>delete this event</b>?',
        confirmText: 'Delete event',
        type: 'is-danger',
        hasIcon: true,
        onConfirm: () => this.deleteEvent()
      })
    },
    deleteEvent () {
      this.axios
        .delete(this.services['summeruniversity'] + '/single/' + this.event.id)
        .then(() => {
          this.$root.showInfo('Event is deleted.')
          this.$router.push({ name: 'oms.summeruniversity.list.all' })
        })
        .catch((err) => this.$root.showError('Could not delete event', err))
    },
    askChangeStatus (newStatus) {
      this.$buefy.dialog.confirm({
        title: 'Change status',
        message: `Are you sure you want to <b>change this event status to "${escapeHtml(newStatus)}"</b>?`,
        confirmText: 'Change status',
        type: 'is-warning',
        hasIcon: true,
        onConfirm: () => this.changeStatus(newStatus)
      })
    },
    changeStatus (newStatus) {
      this.isLoading = true
      const body = { status: newStatus }

      this.axios
        .put(this.services['summeruniversity'] + '/single/' + this.event.id + '/status', body)
        .then(() => {
          this.$root.showInfo(`Event status is now ${newStatus}`)

          // Refetching the event to renew the permissions.
          return this.axios.get(
            this.services['summeruniversity'] + '/single/' + this.$route.params.id
          )
        })
        .then((response) => {
          this.event = response.data.data
          this.can = response.data.permissions
          this.isLoading = false
        })
        .catch((err) => {
          this.isLoading = false
          this.$root.showError('Could not change event status', err)
        })
    },
    askChangePublication (newPublication) {
      this.$buefy.dialog.confirm({
        title: 'Change status',
        message: `Are you sure you want to <b>change this event publication to "${escapeHtml(newPublication)}"</b>?`,
        confirmText: 'Change publication',
        type: 'is-warning',
        hasIcon: true,
        onConfirm: () => this.changePublication(newPublication)
      })
    },
    changePublication (newPublication) {
      this.isLoading = true
      const body = { published: newPublication }

      this.axios
        .put(this.services['summeruniversity'] + '/single/' + this.event.id + '/published', body)
        .then(() => {
          this.$root.showInfo(`Event publication is now ${newPublication}`)

          // Refetching the event to renew the permissions.
          return this.axios.get(
            this.services['summeruniversity'] + '/single/' + this.$route.params.id
          )
        })
        .then((response) => {
          this.event = response.data.data
          this.can = response.data.permissions
          this.isLoading = false
        })
        .catch((err) => {
          this.isLoading = false
          this.$root.showError('Could not change event publication', err)
        })
    },
    askStartOpenCall () {
      this.$buefy.dialog.prompt({
        title: 'Start open call',
        message: 'Set maximum amount of participants',
        inputAttrs: {
          type: 'number',
          required: true,
          'aria-label': 'Maximum number of participants',
          value: this.event.max_participants
        },
        trapFocus: true,
        onConfirm: (newMaxParticipants) => this.changeOpenCall(newMaxParticipants)
      })
    },
    askCloseOpenCall () {
      this.$buefy.dialog.confirm({
        message: 'Are you sure you want to <b>close</b> the open call.',
        confirmText: 'Close open call',
        type: 'is-danger',
        hasIcon: true,
        onConfirm: () => this.changeOpenCall('close')
      })
    },
    changeOpenCall (openCall) {
      this.isLoading = true

      if (openCall === 'close') {
        openCall = { open_call: false }
      } else {
        openCall = { open_call: true, max_participants: openCall }
      }

      this.axios
        .put(
          this.services['summeruniversity'] + '/single/' + this.event.id + '/open_call',
          openCall
        )
        .then(() => {
          this.$root.showInfo('Event open call is successfully changed')

          // Refetching the event to renew the permissions.
          return this.axios.get(
            this.services['summeruniversity'] + '/single/' + this.$route.params.id
          )
        })
        .then((response) => {
          this.event = response.data.data
          this.can = response.data.permissions
          this.isLoading = false
        })
        .catch((err) => {
          this.isLoading = false
          this.$root.showError('Could not change event open call', err)
        })
    },
    fetchSeason () {
      this.axios.get(this.services['summeruniversity'] + '/seasons').then((response) => {
        this.season = response.data.data.find((season) => season.year === this.event.season) || null
      }).catch((err) => {
        if (this.left) return
        this.$root.showError('Could not fetch the season', err)
      })
    },
    onMapLoaded (event) {
      this.map.actions = event.component.actions

      // waiting till the event is loaded.
      /* istanbul ignore else -- the map is only rendered once the event has loaded with locations */
      if (!this.isLoading && this.event.id) {
        this.centerMap()
      }
    },
    centerMap () {
      // we don't know, what'll happen first, the map will load or the event will load.
      // and we need both to be loaded.
      /* istanbul ignore if -- the map, and so this call, only exists for an event with locations */
      if (this.event.locations.length === 0) {
        return
      }

      // if it's a single point, then just centering on it
      if (this.event.locations.length === 1) {
        this.map.actions.jumpTo({
          center: this.event.locations[0].position,
          zoom: 10
        })
        return
      }

      const minCoords = {
        lat: Math.min(...this.event.locations.map((location) => location.position.lat)),
        lng: Math.min(...this.event.locations.map((location) => location.position.lng))
      }
      const maxCoords = {
        lat: Math.max(...this.event.locations.map((location) => location.position.lat)),
        lng: Math.max(...this.event.locations.map((location) => location.position.lng))
      }

      this.map.actions.fitBounds([minCoords, maxCoords], { padding: 50 })
    }
  },
  mounted () {
    this.isLoading = true

    this.axios
      .get(this.services['summeruniversity'] + '/single/' + this.$route.params.id)
      .then((response) => {
        this.event = response.data.data
        this.can = response.data.permissions
        this.isLoading = false

        /* istanbul ignore if -- the map is only rendered after this, so it can't have loaded yet */
        if (this.map.actions) {
          this.centerMap()
        }
      })
      .catch((err) => {
        if (this.left) return

        this.isLoading = false
        if (err.response && err.response.status === 404) {
          this.$root.showError('Event is not found')
        } else {
          this.$root.showError('Some error happened', err)
        }

        this.$router.push({ name: 'oms.summeruniversity.list.all' })
      })
  },
  computed: {
    ...mapGetters({
      loginUser: 'user',
      services: 'services'
    }),
    // mapbox-gl itself, so the map is built as soon as it is shown: vue-mapbox would load it
    // on its own after the map was created, and throw when the map is gone by then (the member
    // left, or the map was taken away). A computed property, so Vue doesn't observe the library.
    mapboxgl () {
      return mapboxgl
    },
    // An open call ends when the SU starts.
    hasStarted () {
      return new Date(this.event.starts) <= new Date()
    },
    // Only organisers and SUCT get `current_publication`. It is less than what SUCT published as
    // long as the season holds it back.
    isHeldBack () {
      return this.event.current_publication !== undefined && this.event.current_publication !== this.event.published
    },
    // From when others see all of a fully published SU: without a date for it, from the minimal
    // publication.
    allInformationDate () {
      if (!this.season || this.event.published !== 'full') return null
      return this.season.full_publication_starts || this.season.minimal_publication_starts
    },
    // From when others see the basic information, unless they see all of it then.
    basicInformationDate () {
      if (!this.season || this.event.current_publication !== 'none') return null
      const date = this.season.minimal_publication_starts
      return date === this.allInformationDate ? null : date
    },
    // Whether the dates of the season keep the member, an organiser, from editing. After the second approval
    // that is not because of the season.
    isLocked () {
      const isOrganizer = this.loginUser && (this.event.organizers || []).some((organizer) => organizer.user_id === this.loginUser.id)
      return Boolean(isOrganizer) && !this.can.edit_summeruniversity && this.event.status !== 'second approval'
    },
    needsSeason () {
      return this.isHeldBack || this.isLocked
    },
    // The city where the SU starts or ends: the edit forms used to store the flag as the text 'true'.
    startLocation () {
      const location = this.event.locations.find((item) => item.start === 'true' || item.start === true)
      return location ? location.name : null
    },
    endLocation () {
      const location = this.event.locations.find((item) => item.end === 'true' || item.end === true)
      return location ? location.name : null
    },
    activeEventApplicationBan () {
      return this.loginUser && this.loginUser.event_application_ban && new Date(this.loginUser.event_application_ban.ban_until) > new Date()
    }
  },
  watch: {
    needsSeason (isNeeded) {
      if (isNeeded) this.fetchSeason()
    }
  },
  beforeDestroy () {
    this.left = true
  }
}
</script>
