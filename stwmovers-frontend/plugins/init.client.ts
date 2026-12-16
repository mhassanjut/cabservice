export default defineNuxtPlugin({
  name: 'stwmovers-init',
  dependsOn: ['pinia'],
  setup() {
    const auth = useAuthStore()
    auth.hydrate()

    // Do not block hydration on this call. A dead API (502/CORS) would leave the page waiting.
    if (auth.cookieAuthEnabled) {
      void auth.bootstrapSession().then((signedIn) => {
        if (signedIn && auth.role === 'CUSTOMER') useCustomerSignIn().close()
      })
    } else if (auth.isLoggedIn && auth.role === 'CUSTOMER') {
      useCustomerSignIn().close()
    }

    auth.listenForAuthChanges(() => {
      if (!auth.cookieAuthEnabled || auth.sessionVerified) return
      auth.authReady = false
      void auth.bootstrapSession()
    })
  },
})
