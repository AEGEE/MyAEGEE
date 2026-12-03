<template>
  <form class="modal-card" @submit.prevent="save()">
    <header class="modal-card-head">
      <p class="modal-card-title">{{ joinRequest ? 'Edit join request' : 'Join body' }}</p>
      <button type="button" class="delete" aria-label="Close" @click="$parent.close()" />
    </header>
    <section class="modal-card-body">
      <div class="content" v-if="!joinRequest">
        <p>
          To help the Local process your join request more efficiently, we strongly encourage you
          to also contact the Local board directly by email after submitting your request.
          Introducing yourself and expressing your motivation to join can help the Local get to
          know you, support the onboarding process, and avoid delays in communication.
        </p>
        <p>
          Local email: {{ body.email }}
          <template v-if="body.website"><br />Website: {{ body.website }}</template>
        </p>
      </div>

      <div class="field">
        <label class="label" for="join-request-motivation">Motivation</label>
        <div class="control">
          <textarea
            id="join-request-motivation"
            class="textarea"
            v-model="motivation"
            placeholder="Why would you like to join?"
          />
        </div>
        <p class="help">The board of {{ body.name }} sees this when they decide on your request.</p>
      </div>
    </section>
    <footer class="modal-card-foot">
      <button type="submit" class="button is-primary" :class="{ 'is-loading': isSaving }" :disabled="isSaving">
        {{ joinRequest ? 'Save motivation' : 'Send join request' }}
      </button>
      <button type="button" class="button" @click="$parent.close()">Cancel</button>
    </footer>
  </form>
</template>

<script>
// Asks to join a body, or changes the motivation of a pending join request.
// `onSaved` gets the join request that the server stored.
export default {
  name: 'JoinRequestModal',
  props: ['body', 'joinRequest', 'services', 'showSuccess', 'showError', 'onSaved'],
  data () {
    return {
      motivation: this.joinRequest && this.joinRequest.motivation ? this.joinRequest.motivation : '',
      isSaving: false
    }
  },
  methods: {
    save () {
      this.isSaving = true

      const url = this.services['core'] + '/bodies/' + this.body.id + '/join-requests'
      const saving = this.joinRequest
        ? this.axios.put(url + '/' + this.joinRequest.id, { motivation: this.motivation })
        : this.axios.post(url, { motivation: this.motivation })

      saving
        .then((response) => {
          this.isSaving = false
          this.showSuccess(this.joinRequest
            ? 'Your motivation is saved.'
            : 'Join request is sent. Please wait until a board member accepts it.')
          this.onSaved(response.data.data)
          this.$parent.close()
        })
        .catch((err) => {
          this.isSaving = false
          if (!this.joinRequest && err.response && err.response.status === 422) {
            this.showError("You've already requested to join this body.")
          } else {
            this.showError(this.joinRequest ? 'Could not save your motivation' : 'Could not send join request', err)
          }
        })
    }
  }
}
</script>
