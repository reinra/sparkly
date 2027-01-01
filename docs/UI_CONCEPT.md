# Sparkly user interface concept

Sparkly helps users get their LEDs to look the way they want, then return to that result later. Its four views cover day-to-day control, effect creation, device management, and LED inspection.

## Devices overview

See what the lights are doing and control them quickly.

- See which devices are reachable, whether their lights are on, what is playing, and whether Sparkly is controlling them.
- Turn each device on or off in one action, without choosing a device mode. Turning the lights back on should restore the previous playback when possible, whether it came from Sparkly or from a recording on the device. Report when the device is unreachable or the previous playback cannot be restored.
- Adjust brightness and release or take over control of a device.
- Add a physical or virtual device and open the relevant workspace for further work.

Keep the overview focused on quick control. Effect browsing belongs in the effect workspace, and LED inspection belongs in the LED view.

### Releasing and taking over control

Power and control are independent. Turning the lights off changes their output. Releasing control stops Sparkly's live output and automation for that device without sending a power-off or mode-change command. The user can then operate the lights with the physical button or another app.

Released control persists per device across reconnects and Sparkly restarts. The overview indicates that Sparkly is not controlling the device and offers **Take over control**. Once the user explicitly takes over, Sparkly reads the current device state and waits for the next command. Quick power and brightness controls are then available again.

## Effect workspace

Create or refine an effect, see how it looks, and use the result.

- Choose a starting effect, create a variant, and adjust colors, movement, or other effect parameters.
- Preview changes as they happen against the target device's LED layout. Continue editing and previewing even while Sparkly has released control of the physical device.
- Play the effect live on the device, or generate and send a recording that the device can play independently. Both actions require Sparkly to control the device. Local file export is a possible future output.

The effect is what the user works on. The device is the target and supplies the layout, compatibility information, and available output options.

## Device view

Manage a specific device and what it stores.

- Inspect device and connection information, reconnect, or remove the device from Sparkly.
- Manage device-level settings such as the operating mode, color calibration, and LED configuration.
- See which recordings are stored on the device and how much space is available. Play or delete stored recordings within the device's capabilities.

Sending a new recording starts from the effect workspace. Playing or managing a recording already on the device starts from the device view.

## LED view

Inspect the LEDs themselves and see how an effect appears on their layout.

- Show individual LEDs in their mapped positions when a layout is available. Show them in sequence when there is no map or when the user wants to inspect LED order. Show wiring or connections when supported.
- Keep the layout useful with no effect running and no live frames available. For a virtual device, let the user adjust its layout here.
- Show LED colors on the same layout when preview frames are available.

## Navigation between views

Each of the four views links directly to the other three. On the devices overview, each device provides links to its effect workspace, device view, and LED view. Links between device-specific views carry the current device forward, and links to the overview return to the device list.

The effect workspace, device view, and LED view each have a device dropdown, following the existing LED view. Selecting another device keeps the current view open on the same tab and changes which device it shows or targets.

Links into and out of the LED view open in a new browser tab, so the LED layout can stay open alongside another view. Links among the devices overview, effect workspace, and device view open in the same tab.
