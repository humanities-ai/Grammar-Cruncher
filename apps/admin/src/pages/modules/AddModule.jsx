import React from "react";
import PageTemplate from "../../components/PageTemplate";
import ModuleForm from "../../forms/modules";

const AddModule = () => {
  return (
    <PageTemplate preventAlertClose={true} title="Add Module">
      <ModuleForm type="add" />
    </PageTemplate>
  );
};

export default AddModule;