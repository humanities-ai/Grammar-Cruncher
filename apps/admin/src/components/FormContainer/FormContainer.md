### **Description:**

The form container is a wrapper that provides the form instance along with the back, next, and submit buttons. It handles the validity for each page as well. This component takes a number of props from its parent.

<br/>

### **Props:**

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| children | node | yes | these are the children elements of the form |
| controlStepChange | function | yes (if form is multi-step) | will return the step number |
| finalStep | boolean | no | if final step set this prop to true. Default value is true |
| id | string | yes | id for the form |
| multiPage | boolean | no | specifies if form has multiple steps. default set to false |
| onSubmit | function | yes | when form is submited this function will be called |
| step | number | yes ( if form is multi-step) | current step number |

---

<br/>
<br/>
