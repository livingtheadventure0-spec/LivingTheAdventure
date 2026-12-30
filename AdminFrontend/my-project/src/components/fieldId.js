import { Children, cloneElement, isValidElement, useId } from "react";

const TEXT_BOXES = ["input", "textarea", "select"];

/**
 * Joins a label to the text box inside a form field, so tapping the label puts the cursor in the box
 * and screen readers say its name. Gives the label's htmlFor and the same children with the id added.
 * Fields made of buttons (no text box of their own) are left as they are.
 */
export function useFieldId(children) {
    const id = useId();
    const parts = Children.toArray(children);
    const at = parts.findIndex((child) => isValidElement(child) && TEXT_BOXES.includes(child.type));
    if (at < 0) return [undefined, children];
    const boxId = parts[at].props.id || id;
    return [boxId, parts.map((child, i) => (i === at ? cloneElement(child, { id: boxId }) : child))];
}
