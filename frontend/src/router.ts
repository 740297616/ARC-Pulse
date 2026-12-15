import { createRouter, type RouterHistory } from 'vue-router'
import MapView from './views/MapView.vue'
import ScheduleView from './views/ScheduleView.vue'
import ArchiveView from './views/ArchiveView.vue'
import AboutView from './views/AboutView.vue'

export function makeRouter(history: RouterHistory) {
  return createRouter({
    history,
    routes: [
      { path: '/', name: 'maps', component: MapView },
      { path: '/timeline', name: 'timeline', component: ScheduleView },
      { path: '/history', name: 'history', component: ArchiveView },
      { path: '/statistics', name: 'statistics', component: ArchiveView },
      { path: '/about', name: 'about', component: AboutView },
      { path: '/:pathMatch(.*)*', redirect: '/' },
    ],
    scrollBehavior(to, from, saved) {
      if (saved) return saved
      if (to.path !== from.path) return { top: 0 }
      return false
    },
  })
}
