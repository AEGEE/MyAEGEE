<template>
  <div class="tile is-ancestor ">
    <div class="tile is-child">
      <h1 class="title">{{ $route.params.candidate_id ? 'Edit the candidature for' : 'Apply for' }} {{ position ? position.name : 'a position' }}</h1>
      <span class="notification is-info" v-if="$route.params.candidate_id">
        To withdraw your candidature, you should send an email to the <a href="mailto:juridical@aegee.eu">Juridical Commission</a>.
      </span>
      <form @submit.prevent="saveCandidate()">
        <div class="field">
          <label class="label" for="statutory-candidate-body">Body <span class="has-text-danger">*</span></label>
          <div class="select" v-show="bodies.length > 0">
            <select id="statutory-candidate-body" v-model="candidate.body_id">
              <option v-for="body in bodies" v-bind:key="body.id" :value="body.id">{{ body.name }}</option>
            </select>
          </div>
          <p class="help is-danger" v-if="errors.body_id">{{ errors.body_id.join(', ') }}</p>
        </div>

        <event-no-body-notification v-show="bodies.length === 0" />

        <div v-if="$route.params.candidate_id">
          <h2 class="subtitle">Update candidature image</h2>

          <figure class="image is-128x128 field" v-if="candidate.image">
            <img
              :src="services['statutory-static'] + candidate.image.frontend_path"
              :alt="'Photo of ' + candidate.first_name + ' ' + candidate.last_name">
          </figure>

          <div class="field is-grouped">
            <div class="control">
              <div class="file has-name">
                <label class="file-label">
                  <input class="file-input" type="file" name="resume" @change="setFile($event)">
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
        </div>
        <div class="tile is-parent" v-else>
          <div class="tile is-child">
            <div class="notification is-info">
              You can upload candidature image after saving it.
            </div>
          </div>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-date-of-birth">Date of birth</label>
          <div class="control">
            <flat-pickr
              id="statutory-candidate-date-of-birth"
              placeholder="Select date"
              class="input"
              required
              :config="dateConfig"
              v-model="candidate.date_of_birth" />
          </div>
          <p class="help is-danger" v-if="errors.date_of_birth">{{ errors.date_of_birth.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-member-since">Member since</label>
          <div class="control">
            <flat-pickr
              id="statutory-candidate-member-since"
              placeholder="Select date"
              class="input"
              required
              :config="dateConfig"
              v-model="candidate.member_since" />
          </div>
          <p class="help is-danger" v-if="errors.member_since">{{ errors.member_since.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-nationality">Nationality</label>
          <div class="control">
            <div class="select">
              <select id="statutory-candidate-nationality" v-model="candidate.nationality">
                <option v-for="(nationality, index) in nationalities" v-bind:key="index">{{ nationality }}</option>
              </select>
            </div>
          </div>
          <p class="help is-danger" v-if="errors.nationality">{{ errors.nationality.join(', ') }}</p>
        </div>

        <div class="field">
          <p class="label">
            Languages
            <tooltip text="To add a language to the list, press either 'tab' or 'enter', or add a comma" />
          </p>
          <div class="control">
            <!-- The component puts its attributes on its wrapper; its text field is named by the placeholder. -->
            <input-tag
              v-if="!isLoading"
              placeholder="Add a language"
              v-model="candidate.languages"
              :before-adding="value => value.trim()" />
          </div>
          <p class="help is-danger" v-if="errors.languages">{{ errors.languages.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-studies">Studies</label>
          <div class="control">
            <input id="statutory-candidate-studies" class="input" type="text" required v-model="candidate.studies" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.studies)" />
          </div>
          <p class="help is-danger" v-if="errors.studies">{{ errors.studies.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-attended-agorae">Attended Agorae</label>
          <div class="control">
            <textarea id="statutory-candidate-attended-agorae" class="textarea" required v-model="candidate.attended_agorae" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.attended_agorae)" />
          </div>
          <p class="help is-danger" v-if="errors.attended_agorae">{{ errors.attended_agorae.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-attended-epm">Attended EPMs</label>
          <div class="control">
            <textarea id="statutory-candidate-attended-epm" class="textarea" required v-model="candidate.attended_epm" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.attended_epm)" />
          </div>
          <p class="help is-danger" v-if="errors.attended_epm">{{ errors.attended_epm.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-attended-conferences">Attended European Events</label>
          <div class="control">
            <textarea id="statutory-candidate-attended-conferences" class="textarea" required v-model="candidate.attended_conferences" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.attended_conferences)" />
          </div>
          <p class="help is-danger" v-if="errors.attended_conferences">{{ errors.attended_conferences.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-european-experience">European level experience</label>
          <div class="control">
            <textarea id="statutory-candidate-european-experience" class="textarea" required v-model="candidate.european_experience" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.european_experience)" />
          </div>
          <p class="help is-danger" v-if="errors.european_experience">{{ errors.european_experience.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-local-experience">Local level experience</label>
          <div class="control">
            <textarea id="statutory-candidate-local-experience" class="textarea" required v-model="candidate.local_experience" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.local_experience)" />
          </div>
          <p class="help is-danger" v-if="errors.local_experience">{{ errors.local_experience.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-related-experience">Position-related experience</label>
          <div class="control">
            <textarea id="statutory-candidate-related-experience" class="textarea" required v-model="candidate.related_experience" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.related_experience)" />
          </div>
          <p class="help is-danger" v-if="errors.related_experience">{{ errors.related_experience.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-external-experience">Non-AEGEE experience</label>
          <div class="control">
            <textarea id="statutory-candidate-external-experience" class="textarea" required v-model="candidate.external_experience" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.external_experience)" />
          </div>
          <p class="help is-danger" v-if="errors.external_experience">{{ errors.external_experience.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-motivation">Motivation</label>
          <div class="control">
            <textarea id="statutory-candidate-motivation" class="textarea" required v-model="candidate.motivation" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.motivation)" />
          </div>
          <p class="help is-danger" v-if="errors.motivation">{{ errors.motivation.join(', ') }}</p>
        </div>

        <div class="field">
          <label class="label" for="statutory-candidate-program">Program</label>
          <div class="control">
            <textarea id="statutory-candidate-program" class="textarea" required v-model="candidate.program" />
          </div>
          <p class="label">Preview <MarkdownTooltip /></p>
          <div class="content">
            <span v-html="$options.filters.markdown(candidate.program)" />
          </div>
          <p class="help is-danger" v-if="errors.program">{{ errors.program.join(', ') }}</p>
        </div>

        <hr />

        <div class="field">
          <label class="checkbox">
            I agree for all my above mentioned personal data to be processed by AEGEE-Europe
            for the purposes of candidature management and Agora organisation. It will be published
            for internal purposes and stored until this consent is withdrawn.
            <input type="checkbox" required v-model="candidate.agreed_to_privacy_policy" />
          </label>
          <p class="help is-danger" v-if="errors.agreed_to_privacy_policy">{{ errors.agreed_to_privacy_policy.join(', ') }}</p>
        </div>

        <div class="field">
          <div class="control">
            <input type="submit" value="Save candidature" :disabled="isSaving" class="button is-primary is-fullwidth" />
          </div>
        </div>
      </form>

      <b-loading is-full-page="false" :active.sync="isLoading" />
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import 'flatpickr/dist/flatpickr.css'
import flatPickr from 'vue-flatpickr-component'
import InputTag from 'vue-input-tag'
import moment from 'moment'

import nationalities from '../../nationalities'
import MarkdownTooltip from '../../components/tooltips/MarkdownTooltip'
import EventNoBodyNotification from '../../components/notifications/EventNoBodyNotification'
import sortBodies from '../../methods/sort-bodies'

// The fields that show statutory's reasons under them.
const FIELDS_WITH_ERRORS = [
  'body_id',
  'date_of_birth',
  'member_since',
  'nationality',
  'languages',
  'studies',
  'attended_agorae',
  'attended_epm',
  'attended_conferences',
  'european_experience',
  'local_experience',
  'related_experience',
  'external_experience',
  'motivation',
  'program',
  'agreed_to_privacy_policy'
]

export default {
  components: {
    flatPickr,
    InputTag,
    MarkdownTooltip,
    EventNoBodyNotification
  },
  name: 'EditCandidate',
  data () {
    return {
      candidate: {
        first_name: '',
        last_name: '',
        date_of_birth: '',
        member_since: '',
        body_id: null,
        body: null,
        languages: [],
        agreed_to_privacy_policy: false
      },
      // The position applied for, which the title names.
      position: null,
      nationalities,
      // Typed dates are accepted, and phones get the same picker.
      dateConfig: {
        allowInput: true,
        disableMobile: true
      },
      bodies: [],
      file: null,
      errors: {},
      isLoading: false,
      isSaving: false
    }
  },
  methods: {
    setFile (event) {
      this.file = event.target.files[0]
    },
    updateImage () {
      const data = new FormData()
      data.append('image', this.file)

      this.axios.post(
        this.services['statutory']
        + '/events/' + this.$route.params.id
        + '/positions/' + this.$route.params.position_id
        + '/candidates/' + this.$route.params.candidate_id
        + '/image',
        data
      ).then((response) => {
        this.$root.showSuccess('Image is updated.')
        // The service answers with the candidature and its new picture.
        this.$set(this.candidate, 'image_id', response.data.data.image_id)
        this.$set(this.candidate, 'image', response.data.data.image)
        this.file = null
      }).catch((err) => this.$root.showError('Could not update image', err))
    },
    saveCandidate () {
      if (!this.candidate.body_id) {
        return this.$root.showError('Please select a body.')
      }

      this.isSaving = true
      this.errors = {}

      const promise = this.$route.params.candidate_id
        ? this.axios.put(this.services['statutory'] + '/events/' + this.$route.params.id + '/positions/' + this.$route.params.position_id + '/candidates/' + this.$route.params.candidate_id, this.candidate)
        : this.axios.post(this.services['statutory'] + '/events/' + this.$route.params.id + '/positions/' + this.$route.params.position_id + '/candidates/', this.candidate)

      promise.then(() => {
        this.isSaving = false
        this.$root.showSuccess('Candidate is saved.')

        // Someone else's candidature is edited by the Juridical Commission, from its own list.
        const prefix = this.$route.params.candidate_id && this.candidate.user_id !== this.loginUser.id ? 'all' : 'approved'
        return this.$router.push({
          name: 'oms.statutory.positions',
          params: { id: this.$route.params.id, prefix }
        })
      }).catch((err) => {
        this.isSaving = false

        if (err.response && err.response.status === 422) { // validation errors
          this.$set(this, 'errors', err.response.data.errors)

          // Reasons that belong to no field of the form (a second candidature for the
          // position) are in the message, also when fields have reasons of their own.
          const other = Object.keys(this.errors).filter((key) => !FIELDS_WITH_ERRORS.includes(key))
          if (other.length > 0) {
            return this.$root.showError(`Some of the candidate data is invalid: ${other.map((key) => this.errors[key].join(', ')).join('; ')}`)
          }

          return this.$root.showError('Some of the candidate data is invalid.')
        }

        this.$root.showError('Could not save candidate', err)
      })
    }
  },
  computed: mapGetters({
    services: 'services',
    loginUser: 'user'
  }),
  mounted () {
    this.axios.get(this.services['statutory'] + '/events/' + this.$route.params.id + '/positions/').then((response) => {
      this.position = response.data.data.find(position => position.id === Number(this.$route.params.position_id))
    }).catch((err) => {
      this.$root.showError('Could not fetch the position', err)
    })

    this.bodies = sortBodies(
      this.loginUser.bodies.filter(body => ['contact', 'contact antenna', 'antenna'].includes(body.type)),
      this.loginUser.primary_body_id
    )

    if (!this.$route.params.candidate_id) {
      // Prefilling values
      this.candidate.first_name = this.loginUser.first_name
      this.candidate.last_name = this.loginUser.last_name
      this.candidate.date_of_birth = moment(this.loginUser.date_of_birth).format('YYYY-MM-DD')
      this.candidate.member_since = moment(this.loginUser.created_at).format('YYYY-MM-DD')

      if (this.bodies.length) {
        this.candidate.body_id = this.bodies[0].id
        this.candidate.body = this.bodies[0]
      }
      return
    }

    this.isLoading = true

    this.axios.get(
      this.services['statutory'] + '/events/' + this.$route.params.id + '/positions/' + this.$route.params.position_id + '/candidates/' + this.$route.params.candidate_id
    ).then((response) => {
      this.$set(this, 'candidate', response.data.data)
      this.$set(this.candidate, 'body', this.loginUser.bodies.find(body => body.id === this.candidate.body_id))

      if (this.candidate.user_id !== this.loginUser.id) {
        // Someone else's candidature (like the JC editing it): the body has to be one of the
        // candidate's bodies, which aren't known here, so it can't be changed from this form.
        this.bodies = [{ id: this.candidate.body_id, name: this.candidate.body_name }]
      }

      this.isLoading = false
    }).catch((err) => {
      this.isLoading = false
      if (err.response && err.response.status === 404) {
        this.$root.showError('Candidature is not found')
      } else {
        this.$root.showError('Some error happened', err)
      }

      this.$router.push({ name: 'oms.statutory.view', params: { id: this.$route.params.id } })
    })
  }
}
</script>
