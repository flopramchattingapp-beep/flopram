export default function WebsiteMotionBackground() {
  return (
    <div className="website-motion-background" aria-hidden="true">
      <div className="website-motion-glow" />
      <div className="website-motion-scene">
        <svg className="website-message-flight" viewBox="0 0 1000 500" fill="none">
          <path
            d="M142 366C308 366 307 145 493 145C682 145 671 337 861 337"
            stroke="url(#message-flight-gradient)"
            strokeWidth="1.5"
            strokeDasharray="5 9"
          />
          <defs>
            <linearGradient id="message-flight-gradient" x1="142" y1="255" x2="861" y2="255" gradientUnits="userSpaceOnUse">
              <stop stopColor="#2F7BFF" stopOpacity=".12" />
              <stop offset=".52" stopColor="#22D3EE" stopOpacity=".68" />
              <stop offset="1" stopColor="#2F7BFF" stopOpacity=".12" />
            </linearGradient>
          </defs>
        </svg>

        <div className="website-motion-phone website-motion-phone-left">
          <div className="website-motion-notch" />
          <div className="website-motion-screen">
            <div className="website-motion-screen-top"><span /><i /></div>
            <div className="website-motion-contact"><span /> <b /></div>
            <div className="website-motion-bubble website-motion-bubble-left">Morning! <i>9:41</i></div>
            <div className="website-motion-bubble website-motion-bubble-right">On my way <i>9:42</i></div>
            <div className="website-motion-input"><span /> <b /></div>
          </div>
        </div>

        <div className="website-motion-phone website-motion-phone-right">
          <div className="website-motion-notch" />
          <div className="website-motion-screen">
            <div className="website-motion-screen-top"><span /><i /></div>
            <div className="website-motion-contact"><span /> <b /></div>
            <div className="website-motion-bubble website-motion-bubble-left">Made it safe? <i>9:42</i></div>
            <div className="website-motion-bubble website-motion-bubble-right">Always. <i>9:43</i></div>
            <div className="website-motion-input"><span /> <b /></div>
          </div>
        </div>

        <div className="website-motion-flying-message">
          <span className="website-motion-message-dot" />
          <span>Private. Delivered.</span>
          <span className="website-motion-message-check">✓</span>
        </div>
        <div className="website-motion-signal website-motion-signal-one" />
        <div className="website-motion-signal website-motion-signal-two" />
      </div>
    </div>
  );
}
