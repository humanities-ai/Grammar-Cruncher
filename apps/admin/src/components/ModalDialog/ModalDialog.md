### **Description:**

The modal dialog component displays a delete confirmation or warning pop-up message. This component takes a number of props from its parent.

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| ariaLabel | string | yes (if messageModalIsOpen is true) | accessibility label for modal dialog |
| controlCloseMessageModal | function | yes | is fired when modal needs to close. function receives 'delete' or 'cancel' if either of those buttons are pressed. |
| message | string | yes (if messageModalIsOpen is true) | message to display in modal dialog |
| messageModalIsOpen | boolean | yes | determines if modal is rendered or not |
| type | string | yes (if messageModalIsOpen is true) | determines if modal dialog is a warning or delete confirmation. Needs to be either 'alert' or 'delete'. |

<br/>

### **Example:**
View code to see how to use modal dialog

```jsx
initialState = {
  modalMessage: undefined,
  modalOpen: false,
  modalType: undefined
};

const handleCloseModal = value => {
  if (value === "delete") {
    // delete item
  }

  return setState({ modalOpen: false });
}

<ModalDialog
  ariaLabel={
    `${state.modalType} confirmation`
  }
  controlCloseMessageModal={handleCloseModal}
  message={state.modalMessage}
  messageModalIsOpen={state.modalOpen}
  type={state.modalType}
/>
```

---

<br/>
<br/>