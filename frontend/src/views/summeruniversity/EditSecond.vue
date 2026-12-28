<template>
  <div class="tile is-ancestor">
    <p v-if="editDenied">You are not allowed to edit this event.</p>
    <div v-else class="tile is-child">
      <h2 class="subtitle">Update event logo</h2>

      <div class="field is-grouped">
        <div class="control">
          <div class="file has-name">
            <label class="file-label">
              <input class="file-input" type="file" @change="setFile($event)">
              <span class="file-cta">
                <span class="file-icon">
                  <font-awesome-icon icon="upload" />
                </span>
                <span class="file-label">
                  Choose a file
                </span>
              </span>
              <span class="file-name">
                {{ file ? file.name : 'Not set.' }}
              </span>
            </label>
          </div>
        </div>

        <div class="control">
          <button type="button" class="button is-info" :disabled="!file" @click="updateImage()">Upload!</button>
        </div>
      </div>

      <hr />

      <form @submit.prevent="saveEvent()">
        <div class="notification is-info">
          <div class="content">
            <p>If you have any questions, please refer to the <a :href="bookletUrl" target="_blank" rel="noopener noreferrer">SU guidelines booklet</a> first.</p>
            <p><i>You need a AEGEE Google Workspace account to be able to see the booklet. In case you don't have one,
              <a href="https://oms-project.atlassian.net/wiki/spaces/HEL/pages/248348673/Requesting+a+Gsuite+account+for+yourself" target="blank">
                here's how to request it
              </a>.</i></p>
            <p><strong>Once the event is saved for the second submission, you are not able to edit information yourself.</strong> So please check everything twice.</p>
            <p>If you will need the event info to be changed after saving, please contact <a href="mailto:suct@aegee.eu">SUCT</a>.</p>
          </div>
        </div>

        <h2 class="subtitle is-fullwidth has-text-centered">Event details</h2>
        <hr />

        <div class="field" v-if="can.editEventType">
          <label class="label" for="su-type">Event type <span class="has-text-danger">*</span></label>
          <div class="select">
            <select id="su-type" v-model="event.type">
              <option v-for="(name, type) in eventTypes" v-bind:key="type" v-bind:value="type">{{ name }}</option>
            </select>
          </div>
          <p class="help is-danger" v-if="errors.type">{{ errors.type.join(', ') }}</p>
        </div>

        <div class="field" v-if="managedTypes.includes(event.type)">
          <label class="label" for="su-season">Season <span class="has-text-danger">*</span></label>
          <div class="select">
            <select id="su-season" v-model="event.season">
              <option v-for="season in seasons" :key="season.year" :value="season.year">{{ season.name }}</option>
            </select>
          </div>
          <p class="help is-danger" v-if="errors.season">{{ errors.season.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="checkbox">
            <strong>Our SU has university support </strong>
            <input type="checkbox" v-model="event.university_support" />
          </label>
          <p class="help is-danger" v-if="errors.university_support">{{ errors.university_support.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-activities-list">List of activities <span class="has-text-danger">*</span></label>
          <div class="control">
            <textarea id="su-activities-list" class="textarea" placeholder="List the main activities here so potential participants know what they can expect from your SU." required v-model="event.activities_list" />
          </div>
          <p class="help is-danger" v-if="errors.activities_list">{{ errors.activities_list.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-course-level">Course level <span class="has-text-danger">*</span></label>
          <div class="select">
            <select id="su-course-level" v-model="event.course_level" required>
              <option v-for="(name, course_level) in courseLevels" v-bind:key="course_level" v-bind:value="course_level">{{ name }}</option>
            </select>
          </div>
          <p class="help is-danger" v-if="errors.course_level">{{ errors.course_level.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-courses">Courses</label>
          <div class="control">
            <textarea id="su-courses" class="textarea" placeholder="List your courses here." v-model="event.courses" />
          </div>
          <p class="help is-danger" v-if="errors.courses">{{ errors.courses.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-trainers">Trainers <span class="has-text-danger">*</span></label>
          <div class="control">
            <textarea id="su-trainers" class="textarea" placeholder="Do not provide names, just explain if they are from a body, experienced members of your local, etc." required v-model="event.trainers" />
          </div>
          <p class="help is-danger" v-if="errors.trainers">{{ errors.trainers.join(', ') }}</p>
        </div>

        <h2 class="subtitle is-fullwidth has-text-centered">Contact information & promotion</h2>
        <hr />

        <div class="field">
          <label class="label" for="su-website">Website <URLTooltip /></label>
          <div class="control">
            <input id="su-website" class="input" type="url" v-model="event.website" />
          </div>
          <p class="help is-danger" v-if="errors.website">{{ errors.website.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label">Social media <URLTooltip /></label>
          <table class="table is-narrowed">
            <tbody>
              <tr v-for="(social_medium, index) in event.social_media" v-bind:key="index">
                <td>
                  <input class="input" type="url" required v-model="social_medium.description" :aria-label="'Social media link ' + (index + 1)" />
                </td>
                <td>
                  <button type="button" class="button is-danger" :aria-label="'Delete social media link ' + (index + 1)" @click="deleteSocialMedia(index)">Delete</button>
                </td>
                <td v-if="event.social_media.length < 3">
                  <button type="button" class="button is-primary" aria-label="Add social media link" @click="addSocialMedia()">+</button>
                </td>
              </tr>
              <tr v-if="event.social_media.length === 0">
                <td colspan="3">No social media links are set.</td>
              </tr>
              <tr v-if="event.social_media.length >= 3">
                <td colspan="3"><strong>At most 3 social media links can be set.</strong></td>
              </tr>
              <tr v-if="event.social_media.length === 0">
                <td colspan="3">
                  <button type="button" class="button is-primary" @click="addSocialMedia()">Add social media link</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="help is-danger" v-if="errors.social_media">{{ errors.social_media.join(', ') }}</p>

        <div class="field">
          <div class="notification is-warning">
            <div class="content">
              <p><strong>COPYRIGHT:</strong> Make sure you own the rights to the photos. Use photos of previous events made by your own local.
                Or use photos from <a href="https://pixabay.com" target="_blank" rel="noopener noreferrer">pixabay.com</a> or <a href="https://pexels.com" target="_blank" rel="noopener noreferrer">pexels.com</a> for example (free to use photos).</p>
            </div>
          </div>
          <label class="label">Photos <span class="has-text-danger">*</span> <URLTooltip /></label>
          <table class="table is-narrowed">
            <tbody>
              <tr v-for="(photo, index) in event.photos" v-bind:key="index">
                <td>
                  <input class="input" type="url" required v-model="photo.description" :aria-label="'Photo link ' + (index + 1)" />
                </td>
                <td>
                  <button type="button" class="button is-danger" :aria-label="'Delete photo link ' + (index + 1)" @click="deletePhotos(index)">Delete</button>
                </td>
                <td v-if="event.photos.length < 6">
                  <button type="button" class="button is-primary" aria-label="Add link to photo" @click="addPhotos()">+</button>
                </td>
              </tr>
              <tr v-if="event.photos.length === 0">
                <td colspan="3">No links to photos are set.</td>
              </tr>
              <tr v-if="event.photos.length >= 6">
                <td colspan="3"><strong>At most 6 links to photos can be set.</strong></td>
              </tr>
              <tr v-if="event.photos.length === 0">
                <td colspan="3">
                  <button type="button" class="button is-primary" @click="addPhotos()">Add link to photo</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="help is-danger" v-if="errors.photos">{{ errors.photos.join(', ') }}</p>

        <div class="field">
          <label class="label" for="su-video">Video <URLTooltip /></label>
          <div class="control">
            <input id="su-video" class="input" type="url" v-model="event.video" />
          </div>
          <p class="help is-danger" v-if="errors.video">{{ errors.video.join(', ') }}</p>
        </div>

        <h2 class="subtitle is-fullwidth has-text-centered">Organisers <span class="has-text-danger">*</span></h2>
        <hr />

        <div class="notification is-info">
          <div class="content">
            <p>The user creating the event automatically becomes an organiser.</p>
            <p>People who are not listed as organisers won't be able to see and manage event applications, even if they are the board members.</p>
            <p><strong>You can only add people from the organising and cooperation bodies.</strong></p>
            <p>Please add at least:<br />
              - 1 main organiser per organising body<br />
              - 1 content manager<br />
              - 1 treasurer<br />
              - 1 incoming responsible</p>
          </div>
        </div>

        <div>
          <b-table
            :data="event.organizers"
            :loading="isLoading">
            <b-table-column field="first_name" label="First and last name" sortable v-slot="props">
              <router-link target="_blank" rel="noopener noreferrer" :to="{ name: 'oms.members.view', params: { id: props.row.user_id } }">
                {{ organizerName(props.row) }}
              </router-link>
            </b-table-column>

            <b-table-column field="role" label="Role" v-slot="props">
              <div class="select">
                <select v-model="props.row.role" :aria-label="'Role of ' + organizerName(props.row)">
                  <option v-for="(name, role) in roles" v-bind:key="role" v-bind:value="role">{{ name }}</option>
                </select>
              </div>
            </b-table-column>

            <b-table-column label="Delete" v-slot="props">
              <button type="button" class="button is-small is-danger" v-if="!props.row.disableEdit" :aria-label="'Delete ' + organizerName(props.row)" @click="deleteOrganizer(props.index)">
                Delete
              </button>
            </b-table-column>

            <template slot="empty">
              <empty-table-stub />
            </template>
          </b-table>
          <p class="help is-danger" v-if="errors.organizers">{{ errors.organizers.join(', ') }}</p>
          <!-- The form sends the bodies and dates of the first part back unchanged; they can still be refused. -->
          <p class="help is-danger" v-if="errors.organizing_bodies">{{ errors.organizing_bodies.join(', ') }}</p>
          <p class="help is-danger" v-if="errors.cooperation">{{ errors.cooperation.join(', ') }}</p>
          <p class="help is-danger" v-if="errors.application_ends">{{ errors.application_ends.join(', ') }}</p>

          <div class="field">
            <label class="label" for="su-add-organizer">Add organiser</label>
            <div class="control">
              <div class="field has-addons">
                <b-autocomplete
                  id="su-add-organizer"
                  v-model="autoComplete.members.name"
                  :data="autoComplete.members.values"
                  open-on-focus="true"
                  :loading="autoComplete.members.loading"
                  @input="query => fetchMembers(query)"
                  @select="organizer => addOrganizer(organizer)">
                  <template slot-scope="props">
                    <div class="media">
                      <div class="media-content">
                        {{ props.option.first_name }}
                        <br>
                        <small> {{ props.option.last_name }} </small>
                      </div>
                    </div>
                  </template>
                </b-autocomplete>
              </div>
            </div>
          </div>
        </div>

        <h2 class="subtitle is-fullwidth has-text-centered">Locations <span class="has-text-danger">*</span></h2>
        <hr />

        <div class="notification is-info">
          <div class="content">
            <p>You can add a location and drag it on the map to the desired point.</p>
            <p>The location name would be displayed as a map marker popup.</p>
            <p>Please mention the name of the city in the 'Name' field, and mention the city the SU starts in and the city the SU ends in.</p>
          </div>
        </div>

        <div class="tile" role="region" aria-label="Map" style="position: relative; height: 400px">
          <MglMap
            :mapboxGl="mapboxgl"
            :accessToken="accessToken"
            :mapStyle="map.style"
            :zoom="map.zoom"
            :scrollZoom="false"
            @load="onMapLoaded"
            :center="map.center">
            <MglNavigationControl position="top-right" />
            <MglMarker
              v-for="(location, index) in event.locations"
              v-bind:key="index"
              :coordinates="location.position"
              color="red"
              :draggable="true"
              @dragend="setMarkerPosition($event, index)" />
          </MglMap>
        </div>

        <!-- Seven columns are wider than a phone: the table scrolls, not the page. -->
        <div class="table-container">
          <table class="table is-narrowed is-stripped is-fullwidth">
            <thead>
              <tr>
                <th>Latitude</th>
                <th>Longitude</th>
                <th>Name</th>
                <th>Description</th>
                <th>Starting city</th>
                <th>Ending city</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="(marker, index) in event.locations" v-bind:key="index">
                <td>{{ marker.position.lat }}</td>
                <td>{{ marker.position.lng }}</td>
                <td>
                  <input type="text" class="input" required v-model="marker.name" :aria-label="'Location ' + (index + 1) + ' name'" />
                </td>
                <td>
                  <textarea class="textarea" v-model="marker.description" :aria-label="'Location ' + (index + 1) + ' description'" />
                </td>
                <td>
                  <b-radio name="start_loc" v-model="marker.start" :native-value="true" @input="chooseCity(index, 'start')">
                    <span class="is-sr-only">Location {{ index + 1 }} is the starting city</span>
                  </b-radio>
                </td>
                <td>
                  <b-radio name="end_loc" v-model="marker.end" :native-value="true" @input="chooseCity(index, 'end')">
                    <span class="is-sr-only">Location {{ index + 1 }} is the ending city</span>
                  </b-radio>
                </td>
                <td>
                  <button type="button" class="button is-danger" :aria-label="'Delete location ' + (index + 1)" @click="deleteLocation(index)">Delete location</button>
                </td>
              </tr>
              <tr v-if="event.locations.length === 0">
                <td colspan="5">No locations added.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p class="help is-danger" v-if="errors.locations">{{ errors.locations.join(', ') }}</p>

        <div class="field">
          <div class="control">
            <button type="button" class="button is-primary" @click="addLocation()">Add new location</button>
          </div>
        </div>

        <h2 class="subtitle is-fullwidth has-text-centered">Participant info</h2>
        <hr />

        <div class="field">
          <label class="label" for="su-pax-confirmation">Confirmation needed <span class="has-text-danger">*</span></label>
          <div class="select">
            <select id="su-pax-confirmation" v-model="event.pax_confirmation">
              <option v-for="(name, pax_confirmation) in paxConfirmations" v-bind:key="pax_confirmation" v-bind:value="pax_confirmation">{{ name }}</option>
            </select>
          </div>
          <p class="help is-danger" v-if="errors.pax_confirmation">{{ errors.pax_confirmation.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-pax-description">Ideal participant <span class="has-text-danger">*</span></label>
          <div class="control">
            <textarea id="su-pax-description" class="textarea" placeholder="Explain what should participants of your SU look like." required v-model="event.pax_description" />
          </div>
          <p class="help is-danger" v-if="errors.pax_description">{{ errors.pax_description.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-special-equipment">Special equipment needed</label>
          <div class="control">
            <textarea id="su-special-equipment" class="textarea" placeholder="Explain if participants need special equipment for your SU." v-model="event.special_equipment" />
          </div>
          <p class="help is-danger" v-if="errors.special_equipment">{{ errors.special_equipment.join(', ') }}</p>
        </div>

        <h2 class="subtitle is-fullwidth has-text-centered">Questions</h2>
        <hr />

        <div class="notification is-info">
          <div class="content">
            <p>If you have any specific questions relevant for the applicants for your SU, you can add them here.</p>
          </div>
        </div>
        <div class="field">
          <table class="table is-narrowed">
            <tbody>
              <tr v-for="(question, index) in event.questions" v-bind:key="index">
                <td>
                  <input class="input" type="text" required v-model="question.description" :aria-label="'Question ' + (index + 1)" />
                </td>
                <td>
                  <button type="button" class="button is-danger" :aria-label="'Delete question ' + (index + 1)" @click="deleteQuestion(index)">Delete</button>
                </td>
                <td v-if="event.questions.length < 3">
                  <button type="button" class="button is-primary" aria-label="Add question" @click="addQuestion()">+</button>
                </td>
              </tr>
              <tr v-if="event.questions.length === 0">
                <td colspan="3">No questions are set.</td>
              </tr>
              <tr v-if="event.questions.length >= 3">
                <td colspan="3"><strong>At most 3 questions can be set.</strong></td>
              </tr>
              <tr v-if="event.questions.length === 0">
                <td colspan="3">
                  <button type="button" class="button is-primary" @click="addQuestion()">Add question</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="help is-danger" v-if="errors.questions">{{ errors.questions.join(', ') }}</p>

        <h2 class="subtitle is-fullwidth has-text-centered">SUCT approval fields</h2>
        <hr />

        <div class="notification is-info">
          <div class="content">
            <p>These fields are visible to SUCT only.</p>
            <p>Please provide the link to Google spreadsheets for the event programme and budget. Be sure that SUCT can open it.</p>
            <p><a href="https://docs.google.com/spreadsheets/u/1/?ftv=1&tgif=d" target="_blank" rel="noopener noreferrer">
              You can take the templates for the budget and programme here.
            </a></p>
            <p><i>
              Note: in case you cannot see AEGEE templates at the link above, try switching to AEGEE Google Workspace account.
              In case you don't have one,
              <a href="https://oms-project.atlassian.net/wiki/spaces/HEL/pages/248348673/Requesting+a+Gsuite+account+for+yourself" target="blank">
                here's how to request it
              </a>.
            </i></p>
          </div>
        </div>

        <div class="field">
          <label class="label" for="su-budget">Link to preliminary budget <span class="has-text-danger">*</span> <URLTooltip /></label>
          <div class="control">
            <input id="su-budget" class="input" type="url" v-model="event.budget" required />
          </div>
          <p class="help is-danger" v-if="errors.budget">{{ errors.budget.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="su-programme-suct">Link to preliminary programme <span class="has-text-danger">*</span> <URLTooltip /></label>
          <div class="control">
            <input id="su-programme-suct" class="input" type="url" v-model="event.programme_suct" required />
          </div>
          <p class="help is-danger" v-if="errors.programme_suct">{{ errors.programme_suct.join(', ') }}</p>
        </div>

        <b-loading is-full-page="false" :active.sync="isLoading" />

        <div class="field">
          <div class="control">
            <input type="submit" value="Save event" :disabled="isSaving" class="button is-primary is-fullwidth" />
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import 'mapbox-gl/dist/mapbox-gl.css'
import mapboxgl from 'mapbox-gl'
import { MglMap, MglMarker, MglNavigationControl } from 'vue-mapbox'
import constants from '../../constants'
import credentials from '../../credentials'
import URLTooltip from '../../components/tooltips/URLTooltip'

export default {
  components: {
    MglMap,
    MglMarker,
    MglNavigationControl,
    URLTooltip
  },
  name: 'EditEvent',
  data () {
    return {
      // Set once the member left the page: what arrives after that is not shown.
      left: false,
      event: {
        id: null,
        name: null,
        url: null,
        image: null,
        photos: [],
        video: null,
        description: '', // so it won't be null and marked() would not error
        email: null,
        website: null,
        social_media: [],
        organizing_bodies: [],
        locations: [],
        questions: [],
        organizers: [],
        budget: null,
        programme_suct: null,
        activities_list: null,
        university_support: false,
        course_level: null,
        courses: null,
        trainers: null,
        pax_confirmation: null,
        pax_description: null,
        special_equipment: null,
        agreed_to_su_terms: false
      },
      autoComplete: {
        members: { name: '', values: [], loading: false }
      },
      map: {
        actions: null,
        style: credentials.MAPS_API_TOKEN,
        center: { lat: 50.8503396, lng: 4.3517103 },
        zoom: 3
      },
      eventTypes: constants.SUMMERUNIVERSITY_TYPES_NAMES,
      paxConfirmations: constants.SUMMERUNIVERSITY_PAX_CONFIRMATIONS,
      roles: constants.SUMMERUNIVERSITY_ROLES,
      bookletUrl: constants.SUMMERUNIVERSITY_BOOKLET_URL,
      courseLevels: constants.SUMMERUNIVERSITY_COURSE_LEVELS,
      file: null,
      seasons: [],
      // The event types the user can manage. Only managers of the event's type can choose its season.
      managedTypes: [],
      can: {
        editEventType: false
      },
      errors: {},
      editDenied: false,
      isLoading: false,
      isSaving: false
    }
  },
  methods: {
    setFile (event) {
      this.file = event.target.files[0]
    },
    updateImage () {
      /* istanbul ignore if -- "Upload!" is disabled until a file is chosen */
      if (!this.file) {
        return
      }

      const data = new FormData()
      data.append('head_image', this.file)

      this.axios.post(this.services['summeruniversity'] + '/single/' + this.$route.params.id + '/upload', data).then(() => {
        this.$root.showSuccess('Event image is updated.')
        this.file = null
      }).catch((err) => {
        this.$root.showError('Could not update image', err)
      })
    },
    fetchMembers (query) {
      if (!query) return

      this.autoComplete.members.values = []
      this.autoComplete.members.loading = true

      if (this.token) this.token.cancel()
      this.token = this.axios.CancelToken.source()

      // Organisers have to be members of an organising or cooperation body, so only those are searched.
      const bodyIds = [...this.event.organizing_bodies, ...(this.event.cooperation || [])].map(body => body.body_id).join(',')
      if (!bodyIds) {
        this.autoComplete.members.loading = false
        return this.$root.showWarning('Please add an organising body first.')
      }

      this.axios.get(this.services['core'] + '/members_search', {
        cancelToken: this.token.token,
        params: { query, body_id: bodyIds }
      }).then((res) => {
        this.autoComplete.members.values = res.data.data
        this.autoComplete.members.loading = false
      }).catch((err) => {
        if (this.axios.isCancel(err)) {
          return
        }

        this.autoComplete.members.loading = false
        this.$root.showError('Could not fetch members', err)
      })
    },
    addOrganizer (organizer) {
      if (this.event.organizers.some(org => org.user_id === organizer.id)) {
        return this.$root.showWarning('This user is already an organiser.')
      }

      this.event.organizers.push({
        user_id: organizer.id,
        first_name: organizer.first_name,
        last_name: organizer.last_name
      })
    },
    // The name of an organiser, once core has given it, and otherwise their user id.
    organizerName (organizer) {
      return [organizer.first_name, organizer.last_name].filter(Boolean).join(' ') || 'Member ' + organizer.user_id
    },
    deleteOrganizer (index) {
      this.event.organizers.splice(index, 1)
    },
    addQuestion () {
      this.event.questions.push({
        name: '',
        description: '',
        required: false
      })
    },
    deleteQuestion (index) {
      this.event.questions.splice(index, 1)
    },
    addSocialMedia () {
      this.event.social_media.push({
        name: '',
        description: ''
      })
    },
    deleteSocialMedia (index) {
      this.event.social_media.splice(index, 1)
    },
    addPhotos () {
      this.event.photos.push({
        name: '',
        description: ''
      })
    },
    deletePhotos (index) {
      this.event.photos.splice(index, 1)
    },
    addLocation () {
      this.event.locations.push({
        name: '',
        description: '',
        position: {
          lat: this.map.center.lat,
          lng: this.map.center.lng
        }
      })
    },
    deleteLocation (index) {
      this.event.locations.splice(index, 1)
    },
    // An SU starts in one location and ends in one: choosing another one unsets the one
    // chosen before. Each row has its own value, so the radios alone would keep both.
    chooseCity (index, key) {
      this.event.locations.forEach((location, other) => {
        if (other !== index && location[key] !== undefined) {
          location[key] = false
        }
      })
    },
    setMarkerPosition (event, index) {
      const newCoords = event.marker.getLngLat()

      this.event.locations[index].position.lat = newCoords.lat
      this.event.locations[index].position.lng = newCoords.lng
    },
    saveEvent () {
      if (this.event.organizers.length === 0) {
        return this.$root.showError('Please add at least one organiser.')
      }

      this.isSaving = true
      this.errors = {}

      // we don't need to pass body objects there
      const eventToSave = JSON.parse(JSON.stringify(this.event))
      // Without the names; an organiser's body, when the SU has one for them, is kept.
      eventToSave.organizers = eventToSave.organizers.map(org => ({ user_id: org.user_id, role: org.role, ...(org.body_id ? { body_id: org.body_id } : {}) }))

      this.axios.put(this.services['summeruniversity'] + '/single/' + this.$route.params.id, eventToSave).then((response) => {
        this.isSaving = false
        this.$root.showSuccess('Event is saved.')

        return this.$router.push({
          name: 'oms.summeruniversity.view',
          params: { id: response.data.data.url || response.data.data.id }
        })
      }).catch((err) => {
        this.isSaving = false

        // Validation errors per field; other 422s only have a message.
        if (err.response && err.response.status === 422 && err.response.data.errors) {
          this.errors = err.response.data.errors
          return this.$root.showError('Some of the event data is invalid.')
        }

        this.$root.showError('Could not save event', err)
      })
    },
    onMapLoaded (event) {
      this.map.actions = event.component.actions

      // waiting till the event is loaded.
      if (!this.isLoading && this.event.id) {
        this.centerMap()
      }
    },
    centerMap () {
      // we don't know, what'll happen first, the map will load or the event will load.
      // and we need both to be loaded.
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
        lat: Math.min(...this.event.locations.map(location => location.position.lat)),
        lng: Math.min(...this.event.locations.map(location => location.position.lng))
      }
      const maxCoords = {
        lat: Math.max(...this.event.locations.map(location => location.position.lat)),
        lng: Math.max(...this.event.locations.map(location => location.position.lng))
      }

      this.map.actions.fitBounds([minCoords, maxCoords], { padding: 50 })
    }
  },
  computed: {
    ...mapGetters({
      services: 'services',
      loginUser: 'user'
    }),
    // mapbox-gl itself, so the map is built as soon as it is shown: vue-mapbox would load it
    // on its own after the map was created, and throw when the map is gone by then (the member
    // left, or the map was taken away). A computed property, so Vue doesn't observe the library.
    mapboxgl () {
      return mapboxgl
    }
  },
  mounted () {
    this.axios.get(this.services['summeruniversity'] + '/seasons').then((response) => {
      this.seasons = response.data.data
    }).catch((err) => this.$root.showError('Could not fetch seasons', err))

    this.axios.get(this.services['core'] + '/my_permissions/').then((response) => {
      this.can.editEventType = response.data.data.some(permission => permission.combined.endsWith('global:edit:su_type'))
      this.managedTypes = Object.keys(this.eventTypes).filter(type => response.data.data.some(permission => permission.combined.endsWith('global:manage_summeruniversity:' + type)))

      return this.axios.get(this.services['summeruniversity'] + '/single/' + this.$route.params.id).then((eventsResponse) => {
        this.event = eventsResponse.data.data
        this.editDenied = !eventsResponse.data.permissions.edit_summeruniversity
        this.can = eventsResponse.data.permissions
        this.can.editEventType = response.data.data.some(permission => permission.combined.endsWith('global:edit:su_type'))

        for (const organizer of this.event.organizers) {
          this.axios.get(this.services['core'] + '/members/' + organizer.user_id).then((organizerResponse) => {
            this.$set(organizer, 'first_name', organizerResponse.data.data.first_name)
            this.$set(organizer, 'last_name', organizerResponse.data.data.last_name)
          }).catch((err) => this.$root.showError('Could not fetch an organiser', err))

          if (this.loginUser.id === organizer.user_id) {
            this.$set(organizer, 'disableEdit', true)
          }
        }

        this.isLoading = false

        // The map may have loaded before the SU: it is centred on the locations now.
        if (this.map.actions) {
          this.centerMap()
        }
      })
    }).catch((err) => {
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
  beforeDestroy () {
    this.left = true
  }
}
</script>
