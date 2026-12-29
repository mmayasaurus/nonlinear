// What the phone says about who could do harm, and about what can be lost. Each sentence stands
// word for word in the plan of the phone or in docs/security/phone.md, and `safety.test.ts` holds
// the two together. So nobody makes one sound better here.

export const LOST_PHONE =
  'A lost phone keeps what it had. After you canceled it, it clears itself when Nonlinear is next opened on it with internet. It also clears its copy when it is opened after 30 days without a word from your Mac, or what you set, but not what was never sent. A thief can get around both. So erase it with Apple’s Find My.'
export const AWAY_FROM_YOUR_MAC =
  'Away from your Mac you can’t cancel a phone. But you can sign in to the account behind the address from any computer and delete the program there. Keep the account, because nobody says who could get its address then. After that no phone reaches your Mac. A canceled one hears of it only once the program is back.'
export const UNLOCKED = 'Whoever has your unlocked phone is you, until you cancel it. They can also tell your agents what to do, and that can’t be taken back.'
export const CLEARED = 'If the app’s data on the phone is cleared, what wasn’t sent yet is gone. The phone always shows how much that is.'
/** What can go wrong with "Never", where the phone clears its copy by itself. */
export const KEPT_FOR_EVER = 'A lost phone keeps your texts for ever.'
/** What can go wrong if an answer goes at once. */
export const GOES_AT_ONCE = 'Then it can’t be taken back.'
