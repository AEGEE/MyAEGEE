<template>
  <div>
    <div class="content">
      <div class="tags">
        <span class="tag is-event-type" v-for="(type, key) in constants.EVENT_TYPES_NAMES" :key="key" :style="{ '--event-type-color': colors[key] }">
          <span class="event-type-swatch" aria-hidden="true" />{{ type }}
        </span>
        <span class="tag is-event-type" :style="{ '--event-type-color': calendarColors.statutory }">
          <span class="event-type-swatch" aria-hidden="true" />Statutory
        </span>
        <span class="tag is-event-type" :style="{ '--event-type-color': calendarColors.summeruniversity }">
          <span class="event-type-swatch" aria-hidden="true" />Summer University
        </span>
        <span class="tag is-event-type" :style="{ '--event-type-color': calendarColors.online }">
          <span class="event-type-swatch" aria-hidden="true" />Online event
        </span>
      </div>
    </div>

    <hr />

    <div role="region" aria-label="Events calendar" :aria-busy="isLoading">
      <FullCalendar
        :options="calendarOptions"
      />
    </div>

    <b-loading :is-full-page="true" :active.sync="isLoading" />
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import moment from 'moment'
import ical from 'ical/ical'
import FullCalendar from '@fullcalendar/vue'
import dayGridPlugin from '@fullcalendar/daygrid'
import constants from '../../constants'
import { EVENT_TYPE_COLORS, CALENDAR_COLORS, EVENT_TAG_TEXT_COLOR } from '../../event-colors'
import sanitizeHtml from '../../methods/sanitize-html'

export default {
  name: 'CalendarEventsView',
  components: {
    FullCalendar // make the <FullCalendar> tag available
  },
  data () {
    return {
      colors: EVENT_TYPE_COLORS,
      calendarColors: CALENDAR_COLORS,
      tagTextColor: EVENT_TAG_TEXT_COLOR,
      constants,
      isLoading: false,
      currentMonthStart: null,
      currentMonthEnd: null,
      calendarOptions: {
        plugins: [dayGridPlugin],
        initialView: 'dayGridMonth',
        eventDisplay: 'block',
        firstDay: 1,
        events: this.fetchEvents,
        displayEventTime: false,
        eventClick: this.eventClick
      }
    }
  },
  methods: {
    eventClick (info) {
      info.jsEvent.preventDefault() // don't let the browser navigate

      if (info.event.url !== '') { // If the event has a non-empty link field
        this.$buefy.dialog.confirm({
          title: info.event.title,
          message: '<strong>Starts: </strong>' + moment(info.event.start).format('D MMMM Y H:mm')
            + '</br><strong>Ends: </strong>' + moment(info.event.end).format('D MMMM Y H:mm')
            + '<hr>' + this.$options.filters.markdown(info.event.extendedProps.description),
          canCancel: '[escape, button, outside]',
          confirmText: 'Event page',
          type: 'is-info',
          onConfirm: () => this.$router.push(info.event.url)
        })
      } else { // If there is no link
        this.$buefy.dialog.alert({
          title: info.event.title,
          message: '<strong>Starts: </strong>' + moment(info.event.start).format('D MMMM Y H:mm')
            + '</br><strong>Ends: </strong>' + moment(info.event.end).format('D MMMM Y H:mm')
            + '<hr>' + sanitizeHtml(info.event.extendedProps.description || ''),
          canCancel: '[escape, outside]',
          confirmText: 'Cancel',
          type: 'is-light'
        })
      }
    },
    fetchEvents () {
      this.isLoading = true

      const onlineEventsUrl = '/services/calendar-cors/calendar/ical/'
        + 'aegee.eu_v5mn651imeqpvs87v4ln7hr1f4@group.calendar.google.com' // ID of the online calendar
        + '/public/basic.ics'

      const eventsPromise = this.axios.get(this.services['events']).then((result) => {
        return result.data.data.map((event) => ({
          title: event.name,
          start: new Date(event.starts),
          end: new Date(event.ends),
          backgroundColor: this.colors[event.type],
          borderColor: this.tagTextColor,
          textColor: this.tagTextColor,
          url: '/events/' + (event.url || event.id),
          description: event.description
        }))
      }).catch((err) => {
        this.$root.showError('Could not load events list', err)
        return []
      })

      const summeruniversityPromise = this.axios.get(this.services['summeruniversity']).then((result) => {
        return result.data.data.map((event) => ({
          title: event.name,
          start: new Date(event.starts),
          end: new Date(event.ends),
          backgroundColor: this.calendarColors.summeruniversity,
          borderColor: this.tagTextColor,
          textColor: this.tagTextColor,
          url: '/summeruniversity/' + (event.url || event.id),
          description: event.description
        }))
      }).catch((err) => {
        this.$root.showError('Could not load Summer Universities list', err)
        return []
      })

      const statutoryPromise = this.axios.get(this.services['statutory']).then((result) => {
        return result.data.data.map((event) => ({
          title: event.name,
          start: new Date(event.starts),
          end: new Date(event.ends),
          backgroundColor: this.calendarColors.statutory,
          borderColor: this.tagTextColor,
          textColor: this.tagTextColor,
          url: '/statutory/' + event.url,
          description: event.description
        }))
      }).catch((err) => {
        this.$root.showError('Could not load statutory events list', err)
        return []
      })

      const onlinePromise = fetch(onlineEventsUrl).then((res) => {
        if (!res.ok) throw new Error(`the calendar answered ${res.status} ${res.statusText}`.trim())
        return res.text()
      }).then((result) => {
        /* Loading the online events Google calendar */
        // The calendar also holds its time zones; only its events are shown.
        const onlineEventsData = Object.values(ical.parseICS(result)).filter((item) => item.type === 'VEVENT')
        return onlineEventsData.map((event) => ({
          title: event.summary,
          start: new Date(event.start),
          end: new Date(event.end),
          backgroundColor: this.calendarColors.online,
          borderColor: this.tagTextColor,
          textColor: this.tagTextColor,
          description: event.description
        }))
      }).catch((err) => {
        this.$root.showError('Could not load online events list', err)
        return []
      })

      Promise.all([
        eventsPromise,
        summeruniversityPromise,
        statutoryPromise,
        onlinePromise
      ]).then(([regular, summeruniversity, statutory, online]) => {
        this.calendarOptions.events = [...regular, ...summeruniversity, ...statutory, ...online]
        this.isLoading = false
      })
    }
  },
  computed: {
    ...mapGetters({
      loginUser: 'user',
      services: 'services'
    })
  }
}
</script>

<style>
  .modal-card-title {
    width: 100%;
  }
</style>
