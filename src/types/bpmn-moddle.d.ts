/**
 * bpmn-moddle (the model layer of bpmn-js) exports no type declaration for its
 * main entry. lib/bpmnDraft.ts narrows the constructor to the methods it uses.
 */
declare module 'bpmn-moddle' {
  export const BpmnModdle: new () => unknown;
}
