<script lang="ts">
	import { DEVICE_ICONS, ICONS, type DeviceIconName, type IconName } from './icons';

	const ICON_BOX = 16;
	const DEVICE_BOX = 20;

	let { name, size = 16, device = false }: { name: IconName | DeviceIconName; size?: number; device?: boolean } = $props();
	const path = $derived(device ? DEVICE_ICONS[name as DeviceIconName] : ICONS[name as IconName]);
	const box = $derived(device ? DEVICE_BOX : ICON_BOX);
</script>

<svg width={size} height={size} viewBox="0 0 {box} {box}" aria-hidden="true">
	<path d={path} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>

<style>
	svg {
		flex: none;
		display: block;
	}
</style>
