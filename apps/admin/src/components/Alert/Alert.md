### **Description:**

The alert component is used for informing the user of certain events.

- Success messages for successfully adding/updating/ or deleting an item
- Warning message for incorrect or not allowed inputs
- Error messages for end of the world stuff

This component doesn’t take in any props from its parent, instead it receives its state from redux.

<br/>

### **Actions:**

| Action      | Arguments                           | File Location                          | Description                                                                                                                                          |
| ----------- | ----------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| closeAlert  | none                                | src/actions/components/alertActions.js | closes and resets the alert                                                                                                                          |
| updateAlert | {message, type, status, statusText} | src/actions/components/alertActions.js | updateAlert takes a single obj as its argument. message and type are needed to display the alert. status and statusText are for referential purposes |

<br/>

### **State:**

| Name       | Type   | Reducer Name | Description                |
| ---------- | ------ | ------------ | -------------------------- |
| message    | string | alert        | alert message              |
| type       | string | alert        | success, warning, or error |
| status     | Number | alert        | status code of submission  |
| statusText | string | alert        | status text of submission  |

<br/>

### **Examples:**

```js
import ReduxWrapper from "../../utils/ReduxWrapper";

const initialState = {
  alert: {
    type: "success",
    message: "This is a success message"
  }
};

<ReduxWrapper state={initialState}>
  <Alert />
</ReduxWrapper>;
```

```js
import ReduxWrapper from "../../utils/ReduxWrapper";

const initialState = {
  alert: {
    type: "warning",
    message: "This is a warning message"
  }
};

<ReduxWrapper state={initialState}>
  <Alert />
</ReduxWrapper>;
```

```js
import ReduxWrapper from "../../utils/ReduxWrapper";

const initialState = {
  alert: {
    type: "error",
    message: "This is a error message"
  }
};

<ReduxWrapper state={initialState}>
  <Alert />
</ReduxWrapper>;
```

---
<br/>
<br/>
