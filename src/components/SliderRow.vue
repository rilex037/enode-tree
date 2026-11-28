<script setup lang="ts">
/**
 * One labelled range slider bound to a store value; writes go through the
 * coalescing history `touch`, so a drag is one undo step (POC sl()).
 */
const props = defineProps<{
  label: string;
  min: number;
  max: number;
  step: number;
}>();

const model = defineModel<number>({ required: true });

const emits = defineEmits<{
  (event: 'input', value: number): void;
}>();
</script>

<template>
  <div class="mt-[5px]">
    <div class="flex justify-between text-etmuted">
      <span>{{ props.label }}</span>
      <b class="font-normal text-ettext">{{ model }}</b>
    </div>
    <input
      type="range"
      class="w-full my-[2px] accent-etaccent"
      :min="props.min"
      :max="props.max"
      :step="props.step"
      :value="model"
      @input="
        model = +($event.target as HTMLInputElement).value;
        emits('input', model);
      "
    />
  </div>
</template>
