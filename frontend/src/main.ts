import { createApp } from 'vue'
import { createWebHistory } from 'vue-router'
import App from './App.vue'
import { makeRouter } from './router'
import './style.css'

const router = makeRouter(createWebHistory())
const app = createApp(App).use(router)
void router.isReady().then(() => app.mount('#app'))
