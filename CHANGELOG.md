# Changelog

All notable user-facing changes to Sparkly are documented in this file.
Grouped by week, labeled with the Monday date.

## Week of 2026-12-28

- Device cards show icons for LED strings, light curtains, and festoon lights. Virtual devices are labeled below their names.
- Restarting the development server restarts live effects with their saved settings. Effects on offline devices start when the devices reconnect. Paused and stopped effects stay stopped.
- The toolbar uses a flag button to switch between English and Estonian. Toolbar icons sit closer together on phones.
- Device cards on phones use more of the screen width, and effect action buttons stay inside their card.
- Use **Continue on your phone** in the toolbar to scan a QR code for the current page. When browsing through localhost, choose a network address if several are available. If Sparkly listens only on this computer, the dialog explains how to enable network access.
- On Windows, run `startDevLan.cmd` to start both dev servers and make the frontend available to phones on the same network.
- **Save effect to device** and **Saved effects** show how many effects are stored and the maximum reported by the controller.
- The send dialog distinguishes full effect slots, insufficient frame storage, and connection failures. When storage is full, open **Saved effects** to free space, then check the available space again in the dialog.
- **Snow on curtain** and **Snow on graph** now default to endless snowfall. The effect library also offers **Piling snow**, blue **Rain**, and green **Matrix** with five-step fading trails for each layout. These presets start at half speed. Both layouts support stepped and smooth movement, a snow color picker, and a trail preview that follows the selected color.
- Curtain snowflakes slow down when frames arrive late so they stay visible on each LED as they fall.
- Fixed grid effects failing to start on 210-LED Twinkly Curtains when the scanned layout misidentifies a drop boundary.
- Added **Saved effects**, on the device list and the device page, showing the effects stored on a Twinkly device with firmware 2.5.6 or newer (except firmware family D). Select **Play** to play a stored effect; this stops Sparkly’s live output. Delete the newest effect, or all of them with **Delete all** (**Shift+Delete**). The device cannot delete an older effect on its own. Every deletion asks for confirmation.
- **Send Movie** is now opened with **Save effect to device**, on both the device list and the device page. Nothing is sent until you choose your settings and select **Create and send**.
- Choose the movie frame rate and length in the send dialog, with quick buttons for common values and **Max**. The default is 30 FPS, or less if the device cannot do that. Effects with an adjustable duration default to 1 minute. Looping effects are measured in cycles, and the dialog shows how long one cycle plays.
- The send dialog shows the estimated size, playback length, and free space on the device, and warns before a movie that does not fit is sent.
- Effects without a preset length, such as **Piling snow on graph**, are rendered as soon as the send dialog opens. The dialog shows the progress and then the real length and size, and sends exactly that recording. Changing the frame rate starts the rendering over.
- On Twinkly firmware 2.5.6 and newer (except firmware family D), a sent movie is added to the device’s movie library and selected for playback.
- The **Movie settings** section has been removed from Device. **Sequence length** appears under Auto-rotate effects while movie-length rotation is active, and no longer affects Send Movie.
- The Estonian interface now says “salvestus” instead of “film”.
- Live output now stops as soon as a movie send starts.
- Added a full-page **LED view** for physical and virtual devices, opened with **Open LED view**. It shows the LED sequence or the actual layout, frames per second, and frame request options, and links back to the device details. Device cards no longer show a live preview.
- Virtual device display options and layout settings are now separate. Virtual LED strings can also use portrait layouts.
- Device previews now reflect the Brightness and Saturation settings.
- Device Debug now shows the firmware version, stored movies with free space, and the playlist of a Twinkly controller.
- Added **Dark Areas** to Slime and Plasma. Increase the slider to grow moving black areas with soft edges.
- Added **Slime (continuous)** and **Plasma (continuous)**. Their patterns keep evolving during live playback. Movies use the length chosen in the send dialog and loop smoothly at the end of the clip.
- Added **White source** for effects that use only white, gray, and black on RGBW devices. Choose **R+G+B** (the default) or **Dedicated W LED** for live playback and movies sent to the device.
- Added **Snow on graph** for mapped LED layouts. Snowflakes fall from the graph's starting LEDs, follow the most direct downhill connection with room, and settle when they cannot go farther. Choose stepped movement or a smooth fade between LEDs. The snow fades out once all starting LEDs have filled, then a new snowfall begins.
- Added **Falling graph** under **Layout → Show lines** in the virtual device preview. Arrows mark downhill connections, green rings mark starting LEDs, and orange dots mark LEDs with no outgoing connection. Downhill connections pass through nearby LEDs along their path where possible. The existing **Graph** option is now **Undirected graph**.
- Renamed the grid-based **Snow** effect to **Snow on curtain**.
- **Undirected graph** now connects LEDs that have no other LED between them, so neighboring strands join in several places. This changes how **Graph Degree** and **Graph Worm** look.

## Week of 2026-12-21

- Add several devices in the same dialog. Each added device is marked in the network list, and you can keep adding devices by IP address.
- Use the Physical device and Virtual device tabs in Add device to connect network lights or create a virtual String or Curtain.
- Close the Add device dialog with the × button in the upper-right corner.
- Removed the one-time Fetch Device Buffer button from the device previews. Use live mode to view the LED buffer.
- Use Sparkly in English or Estonian. Change the interface language in the navigation. Sparkly remembers your choice and shows effect controls in the selected language.
- Built-in effect and preset names now follow the selected language. Custom names and existing clone names stay as saved.
- Browse effects in one searchable list. Combine filters for time behavior, space, pattern continuity, randomness, and purpose. Surface effects can be narrowed to XY, Curtain, or Graph layouts.
- Effect rows show compact, color-coded labels, with tooltips and more detail for the active effect. The time filter distinguishes static patterns, fixed cycles, event-triggered restarts, and ongoing animations.
- Active effect details use tighter rows for ID, name, and type, and show icons and colored backgrounds for classification values and cycle duration.
- The Estonian effect copy button now reads “Kopeeri”.
- Device and effect controls now use collapsible sections for related settings, including Palette, Color correction, and Fade behavior. Sparkly remembers which sections you open or close in your browser.
- Movie settings are now a section under Device. Send Movie stays visible on supported devices, and Sequence length appears under Auto-rotate effects while movie-length rotation is active.
- Fixed drag-to-reorder for HSL and RGB colors in effect settings.
- Color temperature adjustments keep black pixels off and preserve smooth fades to black.
- Launching Sparkly again closes the previous instance and saves pending settings.
- Updates close the running copy from the installation being updated before replacing it.
- The home page now opens Devices directly.
- Dev mode waits for the backend before opening the browser and reloads shared API changes in both servers.
- Device sliders show color gradients and reference ticks where applicable, with values you can type directly.
- Create a virtual String with a configurable LED count or a 210-LED Curtain from Devices. The Curtain preview shows ten drops hanging from one cable, with Ideal and Natural layouts and a horizontal flip option. Natural varies the drop lengths while keeping 21 LEDs per drop.
- The 2D Mapping preview now scales to fit within the preview panel while preserving its proportions.
- Fixed **LEDs per pixel** for 1D effects such as Stars, Random Dots, and Rain. Each group of LEDs now behaves as one pixel in live playback and recorded movies.
- Hidden **LEDs per pixel** for Blocks, Meteor, and effects that show one color across the whole strip. Blocks still has its own minimum and maximum block lengths, now labeled in pixels.
- Physical and virtual Curtains now support 2D effects that address pixels by row and column. The test effects include row and column scans and a white frame with both diagonals.
- Added **Grid Bouncing Ball** with Incremental and Random presets. In Random mode, the ball crosses the intervening columns along the top row before dropping.
- Added **Alternating Columns** with editable Red & Blue, RGB, and Five Colors presets. The palette repeats across the columns, including a partial repeat when needed.
- Added **Snow** for Curtains. White flakes fall smoothly down individual columns and build up from the bottom. Adjust the spawn chance and flake weight range. When the grid fills, it fades to black before the next snowfall. Movie recording stops after the fade.
- Added **Christmas tree example** under **Layout → Wiring** in the 150-LED virtual String preview.
- In a virtual device’s **Layout** menu, choose **Physical wiring**, **Graph**, or **No lines** under **Show lines**. The graph’s green outline marks the highest LED, and orange lines link separate groups. Sparkly remembers the line view in your browser for each virtual device.
- Added **Graph Degree**, a static effect that colors LEDs from blue to red by their number of neighbors.
- Added **Graph Worm**, with up to five individually colored worms that favor the least-visited neighbors, take longer to cross longer edges, and retrace dead ends. Choose stepped movement or a smooth fade between LEDs, and whether worms pass through or bounce when their heads meet.
- Graph Worm’s controls show worm colors on the count slider, a fading trail on the length slider, and icons for movement and collisions. Color rows in palette sections are more compact.

## Week of 2026-03-09

- Added dark mode / light mode theme toggle
- Updated favicon to SVG format for better quality
- Added auto-update support for distribution package

## Week of 2026-03-02

- Added category filtering and search to the effects list
- Added blend mode option to Wave effect
- Added color presets to the color picker
- Color parameter now also supports RGB values
- Fixed re-ordering colors via dragging
- Fixed restoring names of cloned effects

## Week of 2026-02-23

- Added state persistence — settings survive restarts
- Added Live preview with FPS display
- Added confirmation dialog for deleting effects
- Added Rename functionality for effects
- Added Reset effect functionality
- Improved handling of disconnected devices
- Improved device discovery reliability
- Added device discovery support when adding devices
- Added Remove Device support
- Added Add Device support
- Improved Wave effect
- Added Loop Cycles parameter
- Added Auto-Rotate mode for cycling effects
- Fixed effect names in device card
- Switched to Multi Color parameters for richer color control
- Added new Wave effect
- Added Color Change effect
- Added Rainbow Rotate mode for Palette
- Added Multiple Palette Order option
- Added Stars effect
- Added more easing options
- Show effect duration during SendMovie
- Added Blocks effect
- Improved Meteor effect
- Added SendMovie dialog with upload progress
- Show current phase and loop duration in UI
- Fixed showing effect type in production mode
- Added check for another app instance already running
- Removed requirement for config file on first run
- Fixed connecting to a new device
- Automated GitHub dev releases

## Week of 2026-02-16

- Show Animation Type in UI
- Split Effect Engine between 3 animation modes (Live, Loop, Static)
- Added easing function for Random Dots
- Improved Random Dots effect
- Added Any Color palette option
- Added Random Dots effect
- Added Effect Deleting feature
- Added Hue Shift parameters
- Added Leds per Pixel parameter
- Added Color Gain parameters
- Added Invert Colors option
- Added 2D Rotation
- Added Gamma parameter per effect
- Added effect cloning feature
- Show effect names instead of IDs
- Added Multi HSL parameter support

## Week of 2026-02-09

- Effects can now self-contain presets
- Added Mirror effect parameter
- Hide Speed parameter for static effects
- Keep Mapping Mode and Speed per each effect
- Split Device and Effect parameters in UI
- Added 1D-2D mapping mode option
- Added option parameter support
- Fetch device modes from backend
- Added TestAllLedsFlash effect
- Fixed remote access

## Week of 2026-02-02

- Added custom gradient support
- Improved Clouds effect
- Use 3 column layout in Device view
- Added multi-color rain effect
- PingPong custom colors
- Improved UX for color parameters
- Added HSL color picker
- Added build date-time display
- Distribution package now embeds frontend assets
- Open browser automatically on start
- Added packaging distribution
- Added gradients and gamma range
- Mirror LEDs option
- Change Sine frequency
- Added support for effect-specific parameters
- Improved parameter UX — dragging and keyboard
- Added color temperature correction
- Added Gamma correction
- Added FPS parameter
- Added Speed parameter
- Added UI for dynamic parameters
- Fixed Meteor effect on fast speed

## Week of 2026-01-26

- Added 2D mapping buffer display
- Added Gravity Fountain effect
- Added 2D effects with Perlin noise support
- Added basic 2D effect support
- Added device details view
- Added refreshing device state
- Added sending movie support
- Restructured project into 3 modules
- Added Twinkle effect
- Added Rain effect
- Added Meteor effect

## Week of 2026-01-19

- Added Rainbow effect
- Show LEDs in frontend

## Week of 2026-01-05

- Added choosing live effects
- Added backend logging with Pino
- Set brightness from UI
- Added mode display in UI
- Added separate Devices page
- Improved connection error handling
- Added effect library listing
- Added info API

## Week of 2025-12-29

- Added SvelteKit frontend
- Added LED configuration and mapping support
- Added RGB+W support
- Added gradient colors
- Added Rotating effect
- Added static frame effect
- Added brightness control
- Added device summary endpoint
- Initial release — basic Twinkly device communication via UDP
