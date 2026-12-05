<template>
  <div class="content has-text-centered login-block">
    <div class="columns is-vcentered">
      <div class="column is-6 is-offset-3">
        <div class="box">
          <div v-show="error" role="alert" class="has-text-danger" style="word-wrap:break-word;">{{ error }}</div>
          <form v-on:submit.prevent="login">
            <label class="label" for="login-username">Email / Username</label>
            <p class="control">
              <input id="login-username" v-model="data.username" required class="input" type="text" placeholder="username">
            </p>

            <password-toggle required v-model="data.password" placeholder="password" label="Password" />

            <hr>
            <p class="buttons is-centered">
              <button type="submit" class="button is-primary" :disabled="isLoggingIn">Login</button>
              <router-link :to="{ name: 'oms.register', params: { id: 'default' } }" class="button">Register</router-link>
              <router-link :to="{ name: 'oms.password_reset' }" class="button">Forgot your password?</router-link>
            </p>
          </form>
        </div>
        <a width="150" height="50" href="https://auth0.com/?utm_source=oss&utm_medium=gp&utm_campaign=oss" target="_blank" rel="noopener noreferrer" alt="Single Sign On & Token Based Authentication - Auth0"><img width="150" height="50" alt="JWT Auth for open source projects" src="//cdn.auth0.com/oss/badges/a0-badge-dark.png" /></a>
      </div>
    </div>
  </div>
</template>

<script>
import { afterLogin, ignoreNavigationFailure } from '../../methods/navigation'

export default {
  name: 'Login',
  data () {
    return {
      data: {
        username: '',
        password: ''
      },
      error: null,
      isLoggingIn: false
    }
  },
  methods: {
    login () {
      this.error = null
      // Off until core has answered: a double click logs in once.
      this.isLoggingIn = true
      this.$auth.login(this.data).then(() => {
        // The guard may send a member whose profile is incomplete on to complete it.
        this.$router.replace(afterLogin(this.$route.query)).catch(ignoreNavigationFailure).finally(() => { this.isLoggingIn = false })
      }).catch((err) => {
        this.isLoggingIn = false
        if (err.response && err.response.data && err.response.data.message) {
          this.error = err.response.data.message
        } else {
          // Something happened in setting up the request that triggered an Error
          console.log('Error', err.message)
          this.error = 'An error occured while logging in.'
        }
      })
    }
  }
}
</script>

<style lang="scss" scoped>
.is-title {
    text-transform: capitalize;
}

.login-block {
  width: 100%
}
</style>
