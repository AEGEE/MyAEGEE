<template>
  <div id="app" v-touch:swipe.left="swipeLeft" v-touch:swipe.right="swipeRight">
    <nprogress-container />
    <navbar :show="true" />
    <sidebar :show="sidebar.opened" />
    <app-main />
    <hr />
    <footer-bar />
  </div>
</template>

<script>
import { Navbar, Sidebar, AppMain, FooterBar } from 'components/layout/'
import { mapGetters, mapActions } from 'vuex'
import NprogressContainer from './components/NProgress.vue'
import methods from './methods'

export default {
  components: {
    Navbar,
    Sidebar,
    AppMain,
    FooterBar,
    NprogressContainer
  },

  beforeMount () {
    const { body } = document
    const WIDTH = 768
    const RATIO = 3

    const handler = () => {
      if (!document.hidden) {
        const rect = body.getBoundingClientRect()
        const isMobile = rect.width - RATIO < WIDTH
        this.toggleDevice(isMobile ? 'mobile' : 'other')
        this.toggleSidebar({
          opened: !isMobile
        })
      }
    }

    document.addEventListener('visibilitychange', handler)
    window.addEventListener('DOMContentLoaded', handler)
    window.addEventListener('resize', handler)
  },

  computed: mapGetters({
    sidebar: 'sidebar',
    device: 'device'
  }),

  methods: {
    ...mapActions([
      'toggleDevice',
      'toggleSidebar'
    ]),
    ...methods,
    swipeLeft () {
      if (this.sidebar.opened && this.device.isMobile) {
        this.toggleSidebar({ opened: false })
      }
    },
    swipeRight () {
      if (!this.sidebar.opened && this.device.isMobile) {
        this.toggleSidebar({ opened: true })
      }
    }
  }
}
</script>

<style lang="scss">
@import './styles/main.scss';

html, body, #app, .app-main {
  background-color: #fafafa;
}

.nprogress-container {
  position: fixed !important;
  width: 100%;
  height: 50px;
  z-index: 2048;
  pointer-events: none;

  #nprogress {
    $color: linear-gradient(to right, $red-standard 20%, $green-standard 20%, $green-standard 40%, $purple-standard 40%, $purple-standard 60%, $yellow-standard 60%, $yellow-standard 80%, $blue-standard 80%);

    .bar {
      background: $color;
    }
    .peg {
      box-shadow: 0 0 10px $color, 0 0 5px $color;
    }

    .spinner-icon {
      border-top-color: $color;
      border-left-color: $color;
    }
  }
}
</style>
